import Fastify from "fastify";
import dbConnector from "./db-connector.js";

import { handleHttpError } from "./http/error-handler.js";
import { formatValidationErrors } from "./http/validation/validation-error.js";
import tripsRoutes from "./modules/trips/trips.routes.js";

const app = Fastify({
    logger: true,
    ajv: {
        onCreate: (ajv) => {
            ajv.addFormat("positive-bigint", {
                type: "string",
                validate: (value: string) => {
                    if (value.length > 19) return false;
                    const isPositiveInteger = /^[1-9][0-9]*$/.test(value);
                    if (!isPositiveInteger) return false;

                    const isPBBigInt = BigInt(value) <= 9223372036854775807n;
                    return isPBBigInt;
                },
            });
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
