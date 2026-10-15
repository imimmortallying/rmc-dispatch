import type { FastifySchemaValidationError } from "fastify";
import { API_ERRORS, type ValidationFieldError } from "./errors.js";

export class RequestValidationError extends Error {
    constructor(
        readonly fields: ValidationFieldError[],
        errors: FastifySchemaValidationError[],
    ) {
        super(API_ERRORS.VALIDATION_ERROR.body.message, { cause: errors });
        this.name = "RequestValidationError";
    }
}

export function formatValidationErrors(
    errors: FastifySchemaValidationError[],
): RequestValidationError {
    const fields = errors.map((error): ValidationFieldError => {
        switch (error.keyword) {
            case "required": {
                let field = error.instancePath.replace(/^\//, "");
                if (typeof error.params.missingProperty === "string") {
                    field =
                        `${error.instancePath}/${error.params.missingProperty}`.replace(
                            /^\//,
                            "",
                        );
                }
                return { field, code: "REQUIRED" };
            }
            case "pattern": {
                const field = error.instancePath.replace(/^\//, "");
                return { field, code: "INVALID_FORMAT" };
            }
            case "maxLength": {
                const field = error.instancePath.replace(/^\//, "");
                return { field, code: "TOO_LONG" };
            }
            case "format": {
                const field = error.instancePath.replace(/^\//, "");
                return { field, code: "INVALID_FORMAT" };
            }
            default: {
                const field = error.instancePath.replace(/^\//, "");
                return { field, code: "INVALID_VALUE" };
            }
        }
    });

    return new RequestValidationError(fields, errors);
}
