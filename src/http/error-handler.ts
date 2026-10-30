import type { FastifyReply, FastifyRequest } from "fastify";
import {
    ASSIGN_VEHICLE_TO_TRIP_OUTCOME_UNKNOWN_RESPONSE,
    AssignVehicleToTripOutcomeUnknownError,
    CreateTripOutcomeUnknownError,
    CREATE_TRIP_OUTCOME_UNKNOWN_RESPONSE,
} from "../modules/trips/trips.errors.js";
import { HTTP_ERRORS } from "./errors.js";
import { RequestValidationError } from "./validation/validation-error.js";

function isInvalidJsonBodyError(error: unknown): boolean {
    return (
        typeof error === "object" &&
        error !== null &&
        "code" in error &&
        error.code === "FST_ERR_CTP_INVALID_JSON_BODY"
    );
}

export function handleHttpError(
    error: unknown,
    request: FastifyRequest,
    reply: FastifyReply,
) {
    request.log.error({
        err: error,
    }, "unhandled error");

    let apiError;
    switch (true) {
        case error instanceof CreateTripOutcomeUnknownError:
            apiError = CREATE_TRIP_OUTCOME_UNKNOWN_RESPONSE;
            break;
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
        case isInvalidJsonBodyError(error):
            apiError = HTTP_ERRORS.INVALID_JSON;
            break;
        default:
            apiError = HTTP_ERRORS.INTERNAL_ERROR;
    }

    return reply.status(apiError.status).send(apiError.body);
}
