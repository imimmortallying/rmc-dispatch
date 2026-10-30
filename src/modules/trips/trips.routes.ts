import type { FastifyInstance } from "fastify";
import {
    ASSIGN_VEHICLE_TO_TRIP_FAILURE_RESPONSES,
    type AssignVehicleToTripFailureResponseBody,
    type AssignVehicleToTripOutcomeUnknownResponseBody,
    CREATE_TRIP_FAILURE_RESPONSES,
    CREATE_TRIP_OUTCOME_UNKNOWN_RESPONSE,
    type CreateTripFailureResponseBody,
} from "./trips.errors.js";
import type {
    InternalErrorBody,
    ValidationErrorBody,
} from "../../http/errors.js";

import { assignVehicleToTrip, createTrip } from "./trips.service.js";
import {
    assignVehicleToTripSchema,
    type IAssignVehicleToTripRequest,
    type IAssignVehicleToTripResponse,
    createTripSchema,
    type CreateTripRequest,
    type CreateTripResponse,
} from "./trips.schemas.js";

// todo
// 1) Выполнено: createTripSchema и assignVehicleToTripSchema названы по операциям.

// 2) как будто немного неодинаково создаются ф-ии. В одном случае просто поле, а в другом некий input со множеством полей
// может, нужен какой-то более высокий тип конструктор, который всегда будет ждать pool и параметры в унифицированном виде?
// export const createTrip = async (
//     pool: Pool,
//     input: CreateTripRequest,
// )
// export const assignVehicleToTrip = async (
//     pool: Pool,
//     tripId: string,
// )

// 3) может typeof CREATE_TRIP_OUTCOME_UNKNOWN_RESPONSE.body заменить на переменную, а не typeof?
// "5xx":
//     | InternalErrorBody
//     | typeof CREATE_TRIP_OUTCOME_UNKNOWN_RESPONSE.body;

// 4) можно ли попробовать поддерживать однотипную структуру роутов.
// а то в одном if (ok) и в конце
// const failure = CREATE_TRIP_FAILURE_RESPONSES[result.code];
// return reply.status(failure.status).send(failure.body);
//
// , а во втором начало - if (!result.ok), и успех уже в конце и внутри else ветки

// 5)
// в одном роуте ошибка это failure, а в другом apiError

// 6) !Number.isFinite(loadingAt.getTime()) - что за проверка и что за методы

// 7) PourJobRow вручную задаем поля, а не выводим их из бд. Этот вопрос уже обсуждался, не забыть

// 8) смотрю в createTrip и, чтобы проверить логику, приходится вспоминать, а как вообще создается поездка.
// т.е нужно вспомнить, что должна быть заливка, затем проверить объемы и т.п, проверить статус. Эта логика где-то должна быть описана, чтобы
// не приходилось вспоминать и каждый раз ее выводить. Может она уже где-то есть

// 9) createdResult = await insertTrip. planned_loading_start_at: loadingAt.toISOString()
// получается, planned_loading_start_at и второе число перед тем, как передаем в бд,
// сначала получили input.planned_loading_start_at, его обернули в new Date и назвали loadingAt
// а потом еще и toISOString()
// а проверку делаем через !Number.isFinite(loadingAt.getTime()).

// затем в const trip опять делаем loadingAt.toISOString()

// 10) insertTrip. Что за RETURNING id. Хотя понятно, просто я такого не видел раньше

// 11) const created = createdResult.rows[0]; created === undefined
// опять неочевидная проверка из головы created === undefined

// 12) правильно ли const trip пересобирать руками, чтобы вернуть клиенту?

// 13) Выполнено: ESLint требует переносы объектов и их полей; исправление при сохранении TypeScript.

// 14) в обоих роутах встречаются записи вида trip_id: result.tripId. Может, сделать в одном стиле везде?

async function tripsRoutes(fastify: FastifyInstance) {
    fastify.post<{
        Body: CreateTripRequest;
        Reply: {
            201: CreateTripResponse;
            "4xx": CreateTripFailureResponseBody | ValidationErrorBody;
            "5xx":
                | InternalErrorBody
                | typeof CREATE_TRIP_OUTCOME_UNKNOWN_RESPONSE.body;
        };
    }>(
        "/trips",
        {
            schema: createTripSchema,
        },
        async function (req, reply) {
            const result = await createTrip(fastify.pg.pool, req.body);

            if (result.ok) {
                return reply.status(201).send(result.trip);
            }

            if (result.code === "POUR_JOB_VOLUME_EXCEEDED") {
                const failure =
                    CREATE_TRIP_FAILURE_RESPONSES.POUR_JOB_VOLUME_EXCEEDED;

                return reply.status(failure.status).send({
                    code: failure.body.code,
                    message: failure.body.message,
                    remaining_volume_m3: result.remainingVolumeM3,
                });
            }

            const failure = CREATE_TRIP_FAILURE_RESPONSES[result.code];
            return reply.status(failure.status).send(failure.body);
        },
    );

    fastify.post<{
        Body: IAssignVehicleToTripRequest;
        Reply: {
            200: IAssignVehicleToTripResponse;
            "4xx": AssignVehicleToTripFailureResponseBody | ValidationErrorBody;
            "5xx":
                | InternalErrorBody
                | AssignVehicleToTripOutcomeUnknownResponseBody;
        };
    }>(
        "/trips/assign",
        {
            schema: assignVehicleToTripSchema,
        },
        async function (req, reply) {
            const tripId = req.body.trip_id;
            const pool = fastify.pg.pool;

            const result = await assignVehicleToTrip(pool, tripId);

            if (!result.ok) {
                const apiError =
                    ASSIGN_VEHICLE_TO_TRIP_FAILURE_RESPONSES[result.code];
                return reply.status(apiError.status).send(apiError.body);
            } else {
                reply.status(200).send({
                    trip_id: result.tripId,
                    vehicle_id: result.vehicleId,
                });
            }
        },
    );
}

export default tripsRoutes;
