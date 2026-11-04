import type { FastifyReply, FastifyRequest } from "fastify";
import { HTTP_ERRORS } from "./errors.js";
import {
    HttpError,
    type HttpErrorBody,
    type HttpErrorResponse,
} from "./http-error.js";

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
    reply: FastifyReply<{ Reply: HttpErrorBody }>,
) {
    request.log.error(
        {
            err: error,
        },
        "unhandled error",
    );

    let apiError: HttpErrorResponse;
    if (error instanceof HttpError) {
        apiError = error.response;
    } else if (isInvalidJsonBodyError(error)) {
        apiError = HTTP_ERRORS.INVALID_JSON;
    } else {
        apiError = HTTP_ERRORS.INTERNAL_ERROR;
    }

    return reply.status(apiError.status).send(apiError.body);
}
