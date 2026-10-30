import type { Pool } from "pg";
import { rollback, RollbackError } from "../../db/rollback.js";
import { isValidDate } from "../../shared/date-time.js";
import {
    assignVehicleQuery,
    selectAssignedVehicle,
    selectAvailableVehicle,
    selectTripById,
    selectPourJobForAssignment,
    selectPourJobById,
    selectRemainingVolume,
    insertTrip,
} from "./trips.repository.js";
import {
    AssignVehicleToTripOutcomeUnknownError,
    type AssignVehicleToTripFailureCode,
    CreateTripOutcomeUnknownError,
    type CreateTripFailureCode,
} from "./trips.errors.js";
import type {
    CreateTripRequest,
    CreateTripResponse,
    IAssignVehicleToTripResponse,
} from "./trips.schemas.js";

const MAX_ASSIGNMENT_ATTEMPTS = 2;

type AssignVehicleToTripResult =
    | {
          ok: true;
          assignment: IAssignVehicleToTripResponse;
      }
    | {
          ok: false;
          code: AssignVehicleToTripFailureCode;
      };

/**
 * Назначение подходящей свободной машины существующему рейсу.
 * [TX-02: требования и порядок проверок](../../../docs/06_TRANSACTION_SCENARIOS.md#tx02-assign-vehicle-requirements).
 */
export const assignVehicleToTrip = async (
    pool: Pool,
    tripId: string,
): Promise<AssignVehicleToTripResult> => {
    let remainingAttempts = MAX_ASSIGNMENT_ATTEMPTS;

    while (remainingAttempts > 0) {
        const client = await pool.connect();

        // Соединение с неудачным откатом или неизвестным исходом коммита не возвращаем в пул.
        let destroyClient = false;

        // После отправки COMMIT ошибка может означать, что commit в бд выполнен, но бэк не получил ответ
        // т.е. нельзя быть уверенным в результате. Если commit произошел, то rollback выполнять смысла уже нет.
        let isCommitStarted = false;

        try {
            await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");

            // Общий порядок: заливка → рейс → машина. Смена статуса заливки
            // должна блокировать ту же строку до изменения связанных рейсов.
            const pourJobResult = await selectPourJobForAssignment(
                client,
                tripId,
            );
            const pourJob = pourJobResult.rows[0];
            const tripResult = await selectTripById(client, tripId);
            const trip = tripResult.rows[0];

            if (trip === undefined) {
                await rollback(client);
                return {
                    ok: false,
                    code: "NO_TRIP_FOUND",
                };
            }

            if (trip.status !== "PLANNED") {
                await rollback(client);
                return {
                    ok: false,
                    code: "TRIP_INVALID_STATUS",
                };
            }

            if (trip.vehicle_id) {
                await rollback(client);
                return {
                    ok: false,
                    code: "TRIP_ALREADY_ASSIGNED",
                };
            }

            // Перенос рейса между заливками сейчас не реализован.
            // Проверка несовпадения ID — защита на будущее
            if (pourJob === undefined || pourJob.id !== trip.pour_job_id) {
                throw new Error("Заливка рейса изменилась во время назначения");
            }

            if (
                pourJob.status !== "PLANNED" &&
                pourJob.status !== "IN_PROGRESS"
            ) {
                await rollback(client);
                return {
                    ok: false,
                    code: "POUR_JOB_INVALID_STATUS",
                };
            }

            const vehicleResult = await selectAvailableVehicle(
                client,
                trip.planned_volume_m3,
            );
            const vehicle = vehicleResult.rows[0];

            if (vehicle === undefined) {
                await rollback(client);
                return {
                    ok: false,
                    code: "NO_AVAILABLE_VEHICLE",
                };
            }

            const vehicleId = vehicle.id;
            // Пока искали машину, другая транзакция могла успеть назначить её на рейс и завершиться.
            // Мы заблокировали строку машины в vehicles, но первый запрос мог ещё не видеть назначение в trips.
            // Поэтому отдельным запросом проверяем активные рейсы машины ещё раз.
            // READ COMMITTED позволяет этому запросу увидеть уже завершённое назначение.
            const activeTripsResult = await selectAssignedVehicle(
                client,
                vehicleId,
            );

            if (activeTripsResult.rowCount && activeTripsResult.rowCount > 0) {
                await rollback(client);
                remainingAttempts = remainingAttempts - 1;
                continue;
            }

            await assignVehicleQuery(client, vehicleId, tripId);

            isCommitStarted = true;
            await client.query("COMMIT");
            return {
                ok: true,
                assignment: {
                    trip_id: tripId,
                    vehicle_id: vehicleId,
                },
            };
        } catch (error) {
            if (isCommitStarted) {
                // destroyClient = true при ошибке коммита ставим потому,
                // что не уверены в состоянии соединения и не хотим отдавать его следующему запросу.
                destroyClient = true;

                const outcomeUnknownError =
                    new AssignVehicleToTripOutcomeUnknownError(error);
                throw outcomeUnknownError;
            }

            if (error instanceof RollbackError) {
                destroyClient = true;
                throw error;
            }

            try {
                await rollback(client);
            } catch (rollbackError) {
                destroyClient = true;
                throw new AggregateError(
                    [error, rollbackError],
                    "Ошибка операции и последующего отката",
                );
            }

            throw error;
        } finally {
            client.release(destroyClient);
        }
    }

    // Все разрешённые попытки завершились конфликтом повторной проверки занятости.
    return {
        ok: false,
        code: "NO_AVAILABLE_VEHICLE",
    };
};

type CreateTripResult =
    | {
          ok: true;
          trip: CreateTripResponse;
      }
    | {
          ok: false;
          code: Exclude<CreateTripFailureCode, "POUR_JOB_VOLUME_EXCEEDED">;
      }
    | {
          ok: false;
          code: "POUR_JOB_VOLUME_EXCEEDED";
          remainingVolumeM3: string;
      };

/**
 * Создание запланированного рейса без автомобиля.
 * [TX-04: требования и порядок проверок](../../../docs/06_TRANSACTION_SCENARIOS.md#tx04-create-trip-requirements).
 */
export const createTrip = async (
    pool: Pool,
    input: CreateTripRequest,
): Promise<CreateTripResult> => {
    const plannedLoadingStartAt = new Date(input.planned_loading_start_at);
    const plannedSiteArrivalAt = new Date(input.planned_site_arrival_at);

    if (
        !isValidDate(plannedLoadingStartAt) ||
        !isValidDate(plannedSiteArrivalAt) ||
        plannedSiteArrivalAt <= plannedLoadingStartAt
    ) {
        return {
            ok: false,
            code: "TRIP_INVALID_SCHEDULE",
        };
    }

    const plannedLoadingStartAtIso = plannedLoadingStartAt.toISOString();
    const plannedSiteArrivalAtIso = plannedSiteArrivalAt.toISOString();

    const client = await pool.connect();
    let destroyClient = false;
    let isCommitStarted = false;

    try {
        await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
        const pourJob = (await selectPourJobById(client, input.pour_job_id))
            .rows[0];

        if (pourJob === undefined) {
            await rollback(client);
            return {
                ok: false,
                code: "NO_POUR_JOB_FOUND",
            };
        }

        if (!["PLANNED", "IN_PROGRESS", "PAUSED"].includes(pourJob.status)) {
            await rollback(client);
            return {
                ok: false,
                code: "POUR_JOB_INVALID_STATUS",
            };
        }

        const allocationResult = await selectRemainingVolume(
            client,
            input.pour_job_id,
            input.planned_volume_m3,
        );

        const allocation = allocationResult.rows[0];

        if (allocation === undefined) {
            throw new Error("Не удалось рассчитать остаток заливки");
        }
        if (!allocation.fits) {
            await rollback(client);
            return {
                ok: false,
                code: "POUR_JOB_VOLUME_EXCEEDED",
                remainingVolumeM3: allocation.remaining_volume_m3,
            };
        }

        // Один вызов создаёт один элемент плана; назначение машины — отдельная операция.
        const createdResult = await insertTrip(client, {
            ...input,
            planned_loading_start_at: plannedLoadingStartAtIso,
            planned_site_arrival_at: plannedSiteArrivalAtIso,
        });

        const created = createdResult.rows[0];
        if (created === undefined) {
            throw new Error("Созданный рейс не возвращён базой данных");
        }

        const trip: CreateTripResponse = {
            trip_id: created.id,
            pour_job_id: created.pour_job_id,
            status: created.status,
            vehicle_id: created.vehicle_id,
            planned_volume_m3: created.planned_volume_m3,
            planned_loading_start_at:
                created.planned_loading_start_at.toISOString(),
            planned_site_arrival_at:
                created.planned_site_arrival_at.toISOString(),
        };
        isCommitStarted = true;
        await client.query("COMMIT");
        return {
            ok: true,
            trip,
        };
    } catch (error) {
        if (isCommitStarted) {
            destroyClient = true;
            throw new CreateTripOutcomeUnknownError(error);
        }

        if (error instanceof RollbackError) {
            destroyClient = true;
            throw error;
        }

        try {
            await rollback(client);
        } catch (rollbackError) {
            destroyClient = true;
            throw new AggregateError(
                [error, rollbackError],
                "Ошибка создания рейса и последующего отката",
            );
        }
        throw error;
    } finally {
        client.release(destroyClient);
    }
};
