export const HTTP_ERRORS = {
    INTERNAL_ERROR: {
        status: 500,
        body: {
            code: "INTERNAL_ERROR",
            message: "Ошибка сервера",
        },
    },
    VALIDATION_ERROR: {
        status: 400,
        body: {
            code: "VALIDATION_ERROR",
            message: "Проверьте данные запроса",
        },
    },
    INVALID_JSON: {
        status: 400,
        body: {
            code: "INVALID_JSON",
            message: "Тело запроса содержит некорректный JSON",
        },
    },
} as const;

export type InternalErrorBody = typeof HTTP_ERRORS.INTERNAL_ERROR.body;
export type InvalidJsonBody = typeof HTTP_ERRORS.INVALID_JSON.body;

export interface ValidationFieldError {
    field: string;
    code: "REQUIRED" | "INVALID_FORMAT" | "TOO_LONG" | "INVALID_VALUE";
}

export type ValidationErrorBody = typeof HTTP_ERRORS.VALIDATION_ERROR.body & {
    fields: ValidationFieldError[];
};
