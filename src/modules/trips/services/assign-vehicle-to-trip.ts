import type { Pool } from "pg";
import { rollback, RollbackError } from "../../../db/rollback.js";
import {
    assignVehicleQuery,
    hasActiveTripForVehicle,
    selectAvailableVehicle,
    selectTripById,
    selectPourJobForAssignment,
} from "../trips.repository.js";
import {
    AssignVehicleToTripOutcomeUnknownError,
    type AssignVehicleToTripFailureCode,
} from "../trips.errors.js";
import type { IAssignVehicleToTripResponse } from "../trips.schemas.js";
import { lockLoadingPost } from "../loading.repository.js";

type AssignVehicleToTripResult =
    | {
          ok: true;
          assignment: IAssignVehicleToTripResponse;
      }
    | {
          ok: false;
          code: AssignVehicleToTripFailureCode;
      };

const MAX_ASSIGNMENT_ATTEMPTS = 2;

/**
 * Назначение подходящей свободной машины существующему рейсу.
 * [Спецификация назначения машины](../../../../docs/OPERATIONS.md#assign-vehicle).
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
            const pourJob = await selectPourJobForAssignment(
                client,
                tripId,
            );
            const trip = await selectTripById(client, tripId);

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

            const vehicle = await selectAvailableVehicle(
                client,
                trip.planned_volume_m3,
            );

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
            const hasActiveTrip = await hasActiveTripForVehicle(
                client,
                vehicleId,
            );

            if (hasActiveTrip) {
                await rollback(client);
                remainingAttempts = remainingAttempts - 1;
                continue;
            }

            await lockLoadingPost(client);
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
