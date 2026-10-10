export const API_ERRORS = {
    NO_AVAILABLE_VEHICLE: {
        code: "NO_AVAILABLE_VEHICLE",
        message: "Сейчас не удалось подобрать доступный автомобиль",
        statusCode: 409,
    },
    TRIP_ALREADY_ASSIGNED: {
        code: "TRIP_ALREADY_ASSIGNED",
        message: "Рейсу уже назначен автомобиль",
        statusCode: 409,
    },
    NO_TRIP_FOUND: {
        code: "NO_TRIP_FOUND",
        message: "Рейс с таким id не найден",
        statusCode: 404,
    },
    NOT_SUCCESSFUL: {
        code: "NOT_SUCCESSFUL",
        message: "Не удалось назначить автомобиль, повторите попытку",
        statusCode: 404,
    },
} as const;
