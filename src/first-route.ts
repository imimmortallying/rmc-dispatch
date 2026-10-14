import type { FastifyInstance } from "fastify";
import { Pool, type PoolClient } from "pg";
import {
    API_ERRORS,
    type AssignmentFailureBody,
    type AssignmentFailureCode,
    type ServerErrorBody,
    type ValidationErrorBody,
} from "./errors.js";
import {
    assignVehicleQuery,
    selectAssignedVehicle,
    selectAvailableVehicle,
    selectTripById,
} from "./trips.repository.js";
import type { JSONSchemaType } from "ajv";

interface IAssignVehicleToTripRequest {
    trip_id: string;
    vehicle_id: string;
}

interface IAssignVehicleToTripResponse {
    trip_id: number;
    vehicle_id: number;
}

type result =
    | {
          result: "success";
          tripId: string;
          vehicleId: string;
      }
    | {
          result: "failure";
          code: AssignmentFailureCode;
      };

export class AssignmentOutcomeUnknownError extends Error {
    constructor(cause: unknown) {
        // ? что за super(API_ERRORS.ASSIGNMENT_OUTCOME_UNKNOWN.body.message)
        super(API_ERRORS.ASSIGNMENT_OUTCOME_UNKNOWN.body.message, { cause });
        this.name = "AssignmentOutcomeUnknownError";
    }
}

export class RollbackError extends Error {
    constructor(cause: unknown) {
        super("Ошибка операции и последующего отката", { cause });
        this.name = "RollbackError";
    }
}

interface IReply {
    200: IAssignVehicleToTripResponse;
    "4xx": AssignmentFailureBody | ValidationErrorBody;
    "5xx": ServerErrorBody;
}

const rollback = async (client: PoolClient) => {
    try {
        await client.query("ROLLBACK");
    } catch (rollbackError) {
        throw new RollbackError(rollbackError);
    }
};

const processVehicleAssignment = async (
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

            if (tripQuery.rowCount === 0) {
                await rollback(client);
                return {
                    result: "failure",
                    code: "NO_TRIP_FOUND",
                };
            }

            // todo не забыть типизацию
            if (tripQuery.rows[0].vehicle_id) {
                await rollback(client);
                return {
                    result: "failure",
                    code: "TRIP_ALREADY_ASSIGNED",
                };
            }

            //2. поиск подходящего автомобиля
            // как правильно назвать? Какой суффикс?
            const availableVehicleQuery = await selectAvailableVehicle(client);

            const vehicleId = availableVehicleQuery.rows[0]?.id;

            if (availableVehicleQuery.rowCount === 0) {
                await rollback(client);
                return {
                    result: "failure",
                    code: "NO_AVAILABLE_VEHICLE",
                };
            }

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

                const assignmentOutcomeUnknownError =
                    new AssignmentOutcomeUnknownError(error);
                throw assignmentOutcomeUnknownError;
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

    return {
        result: "failure",
        code: "NO_AVAILABLE_VEHICLE",
    };
};

const bodyJsonSchema: JSONSchemaType<IAssignVehicleToTripRequest> = {
    type: "object",
    required: ["trip_id", "vehicle_id"],
    properties: {
        trip_id: { type: "string", pattern: "^[1-9][0-9]{0,4}$" },
        vehicle_id: { type: "string" },
    },
};

const schema = {
    body: bodyJsonSchema,
};

async function routes(fastify: FastifyInstance) {
    fastify.post<{
        Body: IAssignVehicleToTripRequest;
        Reply: IReply;
    }>("/trips/assign", { schema }, async function (req, reply) {
        req.log.info(
            {
                contentType: req.headers["content-type"],
                body: req.body,
                bodyType: typeof req.body,
            },
            "Дошли до обработчика назначения",
        );

        const tripId = req.body.trip_id;
        const pool = fastify.pg.pool;

        const result = await processVehicleAssignment(pool, tripId);

        // todo result result
        if (result.result === "failure") {
            const apiError = API_ERRORS[result.code];
            return reply.status(apiError.status).send(apiError.body);
        } else {
            reply.status(200).send({
                trip_id: Number(result.tripId),
                vehicle_id: Number(result.vehicleId),
            });
        }
    });
}

export default routes;
