import Fastify from "fastify";
import dbConnector from "./db-connector.js";
import { handleHttpError } from "./http/error-handler.js";
import { formatValidationErrors } from "./http/validation/validation-error.js";
import {
    POSITIVE_BIGINT_FORMAT_NAME,
    positiveBigintFormat,
} from "./http/validation/positive-bigint.js";
import tripsRoutes from "./modules/trips/trips.routes.js";

export function buildApp() {
    const app = Fastify({
        logger: true,
        ajv: {
            onCreate: (ajv) => {
                ajv.addFormat(POSITIVE_BIGINT_FORMAT_NAME, positiveBigintFormat);
            },
        },
    });

    app.register(dbConnector);
    app.register(tripsRoutes);

    // При ошибке валидации дополняем эту ошибку.
    app.setSchemaErrorFormatter(formatValidationErrors);
    app.setErrorHandler(handleHttpError);

    return app;
}
