export const API_ERRORS = {
    NO_AVAILABLE_VEHICLE: {
        status: 409,
        body: {
            code: "NO_AVAILABLE_VEHICLE",
            message: "Сейчас не удалось подобрать доступный автомобиль",
        },
    },
    TRIP_ALREADY_ASSIGNED: {
        status: 409,
        body: {
            code: "TRIP_ALREADY_ASSIGNED",
            message: "Рейсу уже назначен автомобиль",
        },
    },
    NO_TRIP_FOUND: {
        status: 404,
        body: {
            code: "NO_TRIP_FOUND",
            message: "Рейс с таким id не найден",
        },
    },
    TRIP_INVALID_STATUS: {
        status: 409,
        body: {
            code: "TRIP_INVALID_STATUS",
            message:
                "Назначение автомобиля доступно только для запланированного рейса",
        },
    },
    ASSIGNMENT_OUTCOME_UNKNOWN: {
        status: 500,
        body: {
            code: "ASSIGNMENT_OUTCOME_UNKNOWN",
            message:
                "Не удалось подтвердить результат назначения. Проверьте состояние рейса",
        },
    },
    INTERNAL_ERROR: {
        status: 500,
        body: {
            code: "INTERNAL_ERROR",
            message: "Ошибка сервера",
        },
    },

    // ошибки валидации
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

// export type ApiErrorCode = keyof typeof API_ERRORS;

export type AssignmentFailureCode =
    | "NO_AVAILABLE_VEHICLE"
    | "TRIP_ALREADY_ASSIGNED"
    | "NO_TRIP_FOUND"
    | "TRIP_INVALID_STATUS";

export type ServerErrorCode = "ASSIGNMENT_OUTCOME_UNKNOWN" | "INTERNAL_ERROR";

export type AssignmentFailureBody =
    (typeof API_ERRORS)[AssignmentFailureCode]["body"];
export type ServerErrorBody = (typeof API_ERRORS)[ServerErrorCode]["body"];

export interface ValidationFieldError {
    field: string;
    code: "REQUIRED" | "INVALID_FORMAT" | "TOO_LONG" | "INVALID_VALUE";
}

export type ValidationErrorBody = typeof API_ERRORS.VALIDATION_ERROR.body & {
    fields: ValidationFieldError[];
};
