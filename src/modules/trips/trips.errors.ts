export const ASSIGN_VEHICLE_TO_TRIP_FAILURE_RESPONSES = {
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

export class AssignVehicleToTripOutcomeUnknownError extends Error {
    constructor(cause: unknown) {
        super(ASSIGN_VEHICLE_TO_TRIP_OUTCOME_UNKNOWN_RESPONSE.body.message, { cause });
        this.name = "AssignVehicleToTripOutcomeUnknownError";
    }
}
