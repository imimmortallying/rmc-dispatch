import Fastify from "fastify";
import dbConnector from "./db-connector.js";
import { handleHttpError } from "./http/error-handler.js";
import { formatValidationErrors } from "./http/validation/validation-error.js";
import {
    POSITIVE_BIGINT_FORMAT_NAME,
    positiveBigintFormat,
} from "./http/validation/positive-bigint.js";
import tripsRoutes from "./modules/trips/trips.routes.js";

// Сборка приложения: создаём Fastify и подключаем БД, маршруты и обработку ошибок.
// HTTP-сервер запускается отдельно в src/index.ts через listen().
export function buildApp() {
    const app = Fastify({
        logger: true,
        ajv: {
            onCreate: (ajv) => {
                ajv.addFormat(
                    POSITIVE_BIGINT_FORMAT_NAME,
                    positiveBigintFormat,
                );
            },
        },
    });

    app.register(dbConnector);
    app.register(tripsRoutes);

    // Если данные запроса не прошли проверку по JSON Schema, Fastify вызывает
    // formatValidationErrors. Функция создаёт RequestValidationError и записывает
    // в fields, какие поля не прошли проверку и почему.
    app.setSchemaErrorFormatter(formatValidationErrors);

    // Fastify передаёт в handleHttpError ошибки проверки запроса, ошибки разбора JSON
    // и необработанные исключения из маршрутов. Функция отправляет клиенту HTTP-ответ.
    app.setErrorHandler(handleHttpError);

    return app;
}
