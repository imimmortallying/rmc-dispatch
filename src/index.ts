import Fastify from "fastify";
import dbConnector from "./db-connector.js";

import {
    ASSIGN_VEHICLE_TO_TRIP_OUTCOME_UNKNOWN_RESPONSE,
    AssignVehicleToTripOutcomeUnknownError,
} from "./modules/trips/trips.errors.js";
import { HTTP_ERRORS } from "./http/errors.js";
import {
    formatValidationErrors,
    RequestValidationError,
} from "./http/validation/validation-error.js";
import tripsRoutes from "./modules/trips/trips.routes.js";

const app = Fastify({
    logger: true,
    ajv: {
        onCreate: (ajv) => {
            ajv.addFormat("positive-bigint", {
                type: "string",
                validate: (value: string) => {
                    if (value.length > 19) return false;
                    const isPositiveInteger = /^[1-9][0-9]*$/.test(value);
                    if (!isPositiveInteger) return false;

                    const isPBBigInt = BigInt(value) <= 9223372036854775807n;
                    return isPBBigInt;
                },
            });
        },
    },
});

app.register(dbConnector);
app.register(tripsRoutes);

// при ошибке валидации дополняем эту ошибку
app.setSchemaErrorFormatter(formatValidationErrors);

// глобальный обработчик
app.setErrorHandler(function (error, request, reply) {
    request.log.error({ err: error }, "unhandled error");

    let apiError;
    switch (true) {
        case error instanceof AssignVehicleToTripOutcomeUnknownError:
            apiError = ASSIGN_VEHICLE_TO_TRIP_OUTCOME_UNKNOWN_RESPONSE;
            break;
        case error instanceof RequestValidationError: {
            const apiError = HTTP_ERRORS.VALIDATION_ERROR;

            return reply.status(apiError.status).send({
                ...apiError.body,
                fields: error.fields,
            });
        }
        // можно ли привести к instanceof(...), чтобы повысить читаемость
        // или хотя бы вынести проверки в ф-ю с понятным названием
        case typeof error === "object" &&
            error !== null &&
            "code" in error &&
            error.code === "FST_ERR_CTP_INVALID_JSON_BODY":
            apiError = HTTP_ERRORS.INVALID_JSON;
            break;
        default:
            apiError = HTTP_ERRORS.INTERNAL_ERROR;
    }

    return reply.status(apiError.status).send(apiError.body);
});

app.listen({ port: 3000 }, function (err, address) {
    if (err) {
        app.log.error(err);
        process.exit(1);
    }
});
