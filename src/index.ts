import Fastify from "fastify";
import dbConnector from "./db-connector.js";

import { handleHttpError } from "./http/error-handler.js";
import { formatValidationErrors } from "./http/validation/validation-error.js";
import {
    POSITIVE_BIGINT_FORMAT_NAME,
    positiveBigintFormat,
} from "./http/validation/positive-bigint.js";
import tripsRoutes from "./modules/trips/trips.routes.js";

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

// при ошибке валидации дополняем эту ошибку
app.setSchemaErrorFormatter(formatValidationErrors);

app.setErrorHandler(handleHttpError);

app.listen({ port: 3000 }, function (err, address) {
    if (err) {
        app.log.error(err);
        process.exit(1);
    }
});
