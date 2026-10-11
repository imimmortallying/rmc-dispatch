import type { FastifyInstance } from "fastify";
import { DatabaseError, Pool, type PoolClient } from "pg";
import { API_ERRORS } from "./errors.js";
import {
    assignVehicleQuery,
    selectAssignedVehicle,
    selectAvailableVehicle,
    selectTripById,
} from "./trips.repository.js";

interface IAssignVehicleToTripRequest {
    trip_id: string;
}

type result =
    | {
          result: "success";
          tripId: string;
          vehicleId: string;
      }
    | { result: "failure"; error: keyof typeof API_ERRORS };

const processVehicleAssignment = async (
    pool: Pool,
    tripId: string,
): Promise<result> => {
    let leftTries = 2;

    while (leftTries > 0) {
        const client = await pool.connect();

        try {
            await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");

            // 1. Проверяем сам рейс
            const tripQuery = await selectTripById(client, tripId);

            if (tripQuery.rowCount === 0) {
                await client.query("ROLLBACK");
                return {
                    result: "failure",
                    error: API_ERRORS.NO_TRIP_FOUND.code,
                };
            }

            // todo не забыть типизацию
            if (tripQuery.rows[0].vehicle_id) {
                await client.query("ROLLBACK");
                return {
                    result: "failure",
                    error: API_ERRORS.TRIP_ALREADY_ASSIGNED.code,
                };
            }

            //2. поиск подходящего автомобиля
            // как правильно назвать? Какой суффикс?
            const availableVehicleQuery = await selectAvailableVehicle(client);

            const vehicleId = availableVehicleQuery.rows[0]?.id;

            if (availableVehicleQuery.rowCount === 0) {
                await client.query("ROLLBACK");
                return {
                    result: "failure",
                    error: API_ERRORS.NO_AVAILABLE_VEHICLE.code,
                };
            }

            // тут нужно проверить id автомобиля из availableVehicleQuery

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
                // выносить? Но где хранить?
                await client.query("ROLLBACK");
                leftTries = leftTries - 1;
                continue;
            }

            await assignVehicleQuery(client, vehicleId, tripId);

            await client.query("COMMIT");
            return {
                result: "success",
                tripId,
                vehicleId,
            };
        } catch (error) {
            await client.query("ROLLBACK");
            return {
                result: "failure",
                error: API_ERRORS.NO_AVAILABLE_VEHICLE.code,
            };
            // throw error;
        } finally {
            client.release();
        }
    }

    return {
        result: "failure",
        error: API_ERRORS.NO_AVAILABLE_VEHICLE.code,
    };
};

async function routes(fastify: FastifyInstance) {
    fastify.post<{ Body: IAssignVehicleToTripRequest }>(
        "/trips/assign",
        async function (req, reply) {
            const tripId = req.body.trip_id;
            const pool = await fastify.pg.pool;

            const result = await processVehicleAssignment(pool, tripId);

            if (result.result === "failure") {
                const error = API_ERRORS[result.error];

                return reply.code(error.statusCode).send({
                    code: error.code,
                    message: error.message,
                });
            } else {
                reply.send({
                    statusCode: 200,
                    tripId: result.tripId,
                    vehicleId: result.vehicleId,
                });
            }
        },
    );
}

export default routes;
