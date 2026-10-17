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

type result =
    | {
          // мб просто status: boolean как в примерах fastify?
          result: "success";
          tripId: string;
          vehicleId: string;
      }
    | {
          result: "failure";
          code: AssignVehicleToTripFailureCode;
      };

export const assignVehicleToTrip = async (
    pool: Pool,
    tripId: string,
): Promise<result> => {
    let leftTries = 2;

    while (leftTries > 0) {
        const client = await pool.connect();

        // если не получится внутри соединения выполнить rollback, то соединение нужно не просто закрыть,
        // а уничтожить. В этом случае бд сама выполнит откат. (формулировку уточнить)
        let destroyClient = false;

        // может быть ситуация, при которой коммит прошел в бд, но бэк не получил ответ или получил ошибку
        // как различить ошибку коммита и ошибку до коммита?
        // если 1, то изменения уже в бд, просто бэк об этом не знает
        // если 2, то изменения можно откатывать
        let isCommitStarted = false;

        try {
            await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");

            // 1. Проверяем сам рейс
            const tripQuery = await selectTripById(client, tripId);
            const trip = tripQuery.rows[0];

            if (trip === undefined) {
                await rollback(client);
                return {
                    result: "failure",
                    code: "NO_TRIP_FOUND",
                };
            }

            if (trip.status !== "PLANNED") {
                await rollback(client);
                return {
                    result: "failure",
                    code: "TRIP_INVALID_STATUS",
                };
            }

            if (trip.vehicle_id) {
                await rollback(client);
                return {
                    result: "failure",
                    code: "TRIP_ALREADY_ASSIGNED",
                };
            }

            //2. поиск подходящего автомобиля
            // как правильно назвать? Какой суффикс?
            const availableVehicleQuery = await selectAvailableVehicle(
                client,
                trip.planned_volume_m3,
            );
            const vehicle = availableVehicleQuery.rows[0];

            if (vehicle === undefined) {
                await rollback(client);
                return {
                    result: "failure",
                    code: "NO_AVAILABLE_VEHICLE",
                };
            }

            const vehicleId = vehicle.id;
            // Проверка найденного автомобиля, если он оказался недоступным для текущего рейса
            // 3. т.к. пока происходил поиск автомобиля, он не был заблокирован, а когда нашелся, его уже назначили на другой рейс
            const isVehicleAlreadyAssignedQuery = await selectAssignedVehicle(
                client,
                vehicleId,
            );

            if (
                isVehicleAlreadyAssignedQuery.rowCount &&
                isVehicleAlreadyAssignedQuery.rowCount > 0
            ) {
                await rollback(client);
                leftTries = leftTries - 1;
                continue;
            }

            await assignVehicleQuery(client, vehicleId, tripId);

            isCommitStarted = true;
            await client.query("COMMIT");
            return {
                result: "success",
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

    // не могу вспомнить, почему этот тут
    // видимо, сработает, если из while не будет return. Надо оставить понятные комментарии
    return {
        result: "failure",
        code: "NO_AVAILABLE_VEHICLE",
    };
};
