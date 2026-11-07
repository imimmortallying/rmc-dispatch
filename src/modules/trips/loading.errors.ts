import { HttpError } from "../../http/http-error.js";

export const LOADING_FAILURE_RESPONSES = {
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
            message: "Статус рейса не допускает это действие",
        },
    },
    TRIP_HAS_NO_VEHICLE: {
        status: 409,
        body: {
            code: "TRIP_HAS_NO_VEHICLE",
            message: "Рейсу не назначена машина",
        },
    },
    VEHICLE_NOT_OPERATIONAL: {
        status: 409,
        body: {
            code: "VEHICLE_NOT_OPERATIONAL",
            message: "Назначенная машина неисправна",
        },
    },
    POUR_JOB_INVALID_STATUS: {
        status: 409,
        body: {
            code: "POUR_JOB_INVALID_STATUS",
            message: "Статус заливки не допускает обслуживание",
        },
    },
    TRIP_NOT_FIRST_IN_QUEUE: {
        status: 409,
        body: {
            code: "TRIP_NOT_FIRST_IN_QUEUE",
            message: "Рейс не первый в очереди загрузки",
        },
    },
    TRIP_LOADING_NOT_DUE: {
        status: 409,
        body: {
            code: "TRIP_LOADING_NOT_DUE",
            message: "Плановое время загрузки ещё не наступило",
        },
    },
    LOADING_POST_BUSY: {
        status: 409,
        body: {
            code: "LOADING_POST_BUSY",
            message: "Пост занят другим рейсом",
        },
    },
    TRIP_LOADING_ALREADY_STARTED: {
        status: 409,
        body: {
            code: "TRIP_LOADING_ALREADY_STARTED",
            message: "Начало замеса уже подтверждено",
        },
    },
    TRIP_LOADING_NOT_STARTED: {
        status: 409,
        body: {
            code: "TRIP_LOADING_NOT_STARTED",
            message: "Начало замеса ещё не подтверждено",
        },
    },
    LOADED_VOLUME_EXCEEDS_PLANNED: {
        status: 409,
        body: {
            code: "LOADED_VOLUME_EXCEEDS_PLANNED",
            message: "Фактический объём превышает плановый",
        },
    },
} as const;

export type LoadingFailureCode = keyof typeof LOADING_FAILURE_RESPONSES;
export type LoadingFailureBody =
    (typeof LOADING_FAILURE_RESPONSES)[LoadingFailureCode]["body"];

export class LoadingOutcomeUnknownError extends HttpError {
    constructor(operation: "ACCEPT" | "START" | "FINISH", cause: unknown) {
        super(
            {
                status: 500,
                body: {
                    code: `LOADING_${operation}_OUTCOME_UNKNOWN`,
                    message:
                        "Не удалось подтвердить результат обслуживания. Проверьте состояние рейса перед повтором",
                },
            },
            {
                cause,
            },
        );
        this.name = "LoadingOutcomeUnknownError";
    }
}
