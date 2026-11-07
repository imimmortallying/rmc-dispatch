import { HttpError } from "../../http/http-error.js";

export const ASSIGN_VEHICLE_TO_TRIP_FAILURE_RESPONSES = {
    POUR_JOB_INVALID_STATUS: {
        status: 409,
        body: {
            code: "POUR_JOB_INVALID_STATUS",
            message: "Состояние заливки не допускает назначение автомобиля",
        },
    },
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
} as const;

export const ASSIGN_VEHICLE_TO_TRIP_OUTCOME_UNKNOWN_RESPONSE = {
    status: 500,
    body: {
        code: "ASSIGNMENT_OUTCOME_UNKNOWN",
        message:
            "Не удалось подтвердить результат назначения. Проверьте состояние рейса",
    },
} as const;

export type AssignVehicleToTripFailureCode =
    keyof typeof ASSIGN_VEHICLE_TO_TRIP_FAILURE_RESPONSES;

export type AssignVehicleToTripFailureResponseBody =
    (typeof ASSIGN_VEHICLE_TO_TRIP_FAILURE_RESPONSES)[AssignVehicleToTripFailureCode]["body"];
export type AssignVehicleToTripOutcomeUnknownResponseBody =
    typeof ASSIGN_VEHICLE_TO_TRIP_OUTCOME_UNKNOWN_RESPONSE.body;

export class AssignVehicleToTripOutcomeUnknownError extends HttpError {
    constructor(cause: unknown) {
        super(ASSIGN_VEHICLE_TO_TRIP_OUTCOME_UNKNOWN_RESPONSE, {
            cause,
        });
        this.name = "AssignVehicleToTripOutcomeUnknownError";
    }
}

export const CREATE_TRIP_FAILURE_RESPONSES = {
    NO_POUR_JOB_FOUND: {
        status: 404,
        body: {
            code: "NO_POUR_JOB_FOUND",
            message: "Заливка с таким id не найдена",
        },
    },
    POUR_JOB_INVALID_STATUS: {
        status: 409,
        body: {
            code: "POUR_JOB_INVALID_STATUS",
            message: "Состояние заливки не допускает создание рейса",
        },
    },
    POUR_JOB_VOLUME_EXCEEDED: {
        status: 409,
        body: {
            code: "POUR_JOB_VOLUME_EXCEEDED",
            message: "Объём рейса превышает нераспределённый остаток заливки",
        },
    },
    TRIP_INVALID_SCHEDULE: {
        status: 400,
        body: {
            code: "TRIP_INVALID_SCHEDULE",
            message: "Прибытие должно быть позже начала загрузки",
        },
    },
} as const;

export type CreateTripFailureCode = keyof typeof CREATE_TRIP_FAILURE_RESPONSES;
export type CreateTripFailureResponseBody =
    (typeof CREATE_TRIP_FAILURE_RESPONSES)[CreateTripFailureCode]["body"] & {
        remaining_volume_m3?: string;
    };

export const CREATE_TRIP_OUTCOME_UNKNOWN_RESPONSE = {
    status: 500,
    body: {
        code: "TRIP_CREATION_OUTCOME_UNKNOWN",
        message:
            "Не удалось подтвердить создание рейса. Проверьте рейсы заливки перед повтором",
    },
} as const;

export type CreateTripOutcomeUnknownResponseBody =
    typeof CREATE_TRIP_OUTCOME_UNKNOWN_RESPONSE.body;

export class CreateTripOutcomeUnknownError extends HttpError {
    constructor(cause: unknown) {
        super(CREATE_TRIP_OUTCOME_UNKNOWN_RESPONSE, {
            cause,
        });
        this.name = "CreateTripOutcomeUnknownError";
    }
}

export class RemainingVolumeResultError extends Error {
    constructor() {
        super(
            "Расчёт остатка заливки должен вернуть одну строку с объёмом и признаком fits",
        );
        this.name = "RemainingVolumeResultError";
    }
}
