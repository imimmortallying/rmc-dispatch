import Fastify from "fastify";
import dbConnector from "./db-connector.js";
import routes, { AssignmentOutcomeUnknownError } from "./first-route.js";
import { API_ERRORS } from "./errors.js";
import {
    formatValidationErrors,
    RequestValidationError,
} from "./validation-error.js";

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
app.register(routes);

// при ошибке валидации дополняем эту ошибку
app.setSchemaErrorFormatter(formatValidationErrors);

// глобальный обработчик
app.setErrorHandler(function (error, request, reply) {
    request.log.error({ err: error }, "unhandled error");

    let apiError;
    switch (true) {
        case error instanceof AssignmentOutcomeUnknownError:
            apiError = API_ERRORS.ASSIGNMENT_OUTCOME_UNKNOWN;
            break;
        case error instanceof RequestValidationError: {
            const apiError = API_ERRORS.VALIDATION_ERROR;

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
            apiError = API_ERRORS.INVALID_JSON;
            break;
        default:
            apiError = API_ERRORS.INTERNAL_ERROR;
    }

    return reply.status(apiError.status).send(apiError.body);
});

app.listen({ port: 3000 }, function (err, address) {
    if (err) {
        app.log.error(err);
        process.exit(1);
    }
});
