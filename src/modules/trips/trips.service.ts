import type { Pool } from "pg";
import { rollback, RollbackError } from "../../db/rollback.js";
import {
    assignVehicleQuery,
    selectAssignedVehicle,
    selectAvailableVehicle,
    selectTripById,
} from "./trips.repository.js";
import {
    AssignVehicleToTripOutcomeUnknownError,
    type AssignVehicleToTripFailureCode,
} from "./trips.errors.js";

const MAX_ASSIGNMENT_ATTEMPTS = 2;

type AssignVehicleToTripResult =
    | {
          ok: true;
          tripId: string;
          vehicleId: string;
      }
    | {
          ok: false;
          code: AssignVehicleToTripFailureCode;
      };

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
                tripId,
                vehicleId,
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
