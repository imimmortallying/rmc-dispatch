import type { FastifySchemaValidationError } from "fastify";
import {
    HTTP_ERRORS,
    type ValidationFieldError,
    type ValidationErrorBody,
} from "../errors.js";
import { HttpError } from "../http-error.js";

const VALIDATION_KEYWORDS = {
    REQUIRED: "required",
    PATTERN: "pattern",
    FORMAT: "format",
    MAX_LENGTH: "maxLength",
} as const;

type KnownValidationKeyword =
    (typeof VALIDATION_KEYWORDS)[keyof typeof VALIDATION_KEYWORDS];

function isKnownValidationKeyword(
    keyword: string,
): keyword is KnownValidationKeyword {
    return Object.values(VALIDATION_KEYWORDS).some((value) => value === keyword);
}

export class RequestValidationError extends HttpError<ValidationErrorBody> {
    constructor(
        readonly fields: ValidationFieldError[],
        errors: FastifySchemaValidationError[],
    ) {
        super(
            {
                status: HTTP_ERRORS.VALIDATION_ERROR.status,
                body: {
                    ...HTTP_ERRORS.VALIDATION_ERROR.body,
                    fields,
                },
            },
            {
                cause: errors,
            },
        );
        this.name = "RequestValidationError";
    }
}
const prepareField = (value: string) => value.replace(/^\//, "");

export function formatValidationErrors(
    errors: FastifySchemaValidationError[],
): RequestValidationError {
    const fields = errors.map((error): ValidationFieldError => {
        const keyword = error.keyword;
        if (!isKnownValidationKeyword(keyword)) {
            const field = prepareField(error.instancePath);
            return {
                field,
                code: "INVALID_VALUE",
            };
        }

        switch (keyword) {
            case VALIDATION_KEYWORDS.REQUIRED: {
                let field = error.instancePath.replace(/^\//, "");
                if (typeof error.params.missingProperty === "string") {
                    field = prepareField(
                        `${error.instancePath}/${error.params.missingProperty}`,
                    );
                }
                return {
                    field,
                    code: "REQUIRED",
                };
            }
            case VALIDATION_KEYWORDS.PATTERN: {
                const field = prepareField(error.instancePath);
                return {
                    field,
                    code: "INVALID_FORMAT",
                };
            }
            case VALIDATION_KEYWORDS.MAX_LENGTH: {
                const field = prepareField(error.instancePath);
                return {
                    field,
                    code: "TOO_LONG",
                };
            }
            case VALIDATION_KEYWORDS.FORMAT: {
                const field = prepareField(error.instancePath);
                return {
                    field,
                    code: "INVALID_FORMAT",
                };
            }
            default: {
                const unhandled: never = keyword;
                throw new Error(`Unhandled validation keyword: ${unhandled}`);
            }
        }
    });

    return new RequestValidationError(fields, errors);
}
