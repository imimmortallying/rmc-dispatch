import type { FastifySchemaValidationError } from "fastify";
import {
    HTTP_ERRORS,
    type ValidationFieldError,
} from "../errors.js";

export class RequestValidationError extends Error {
    constructor(
        readonly fields: ValidationFieldError[],
        errors: FastifySchemaValidationError[],
    ) {
        super(HTTP_ERRORS.VALIDATION_ERROR.body.message, { cause: errors });
        this.name = "RequestValidationError";
    }
}
const prepareField = (value: string) => value.replace(/^\//, "");

export function formatValidationErrors(
    errors: FastifySchemaValidationError[],
): RequestValidationError {
    const fields = errors.map((error): ValidationFieldError => {
        switch (error.keyword) {
            case "required": {
                let field = error.instancePath.replace(/^\//, "");
                if (typeof error.params.missingProperty === "string") {
                    field = prepareField(
                        `${error.instancePath}/${error.params.missingProperty}`,
                    );
                }
                return { field, code: "REQUIRED" };
            }
            case "pattern": {
                const field = prepareField(error.instancePath);
                return { field, code: "INVALID_FORMAT" };
            }
            case "maxLength": {
                const field = prepareField(error.instancePath);
                return { field, code: "TOO_LONG" };
            }
            case "format": {
                const field = prepareField(error.instancePath);
                return { field, code: "INVALID_FORMAT" };
            }
            default: {
                const field = prepareField(error.instancePath);
                return { field, code: "INVALID_VALUE" };
            }
        }
    });

    return new RequestValidationError(fields, errors);
}
