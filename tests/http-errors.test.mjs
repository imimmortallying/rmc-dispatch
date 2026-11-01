import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { handleHttpError } from "../dist/http/error-handler.js";
import { HTTP_ERRORS } from "../dist/http/errors.js";
import { RequestValidationError } from "../dist/http/validation/validation-error.js";
import {
    AssignVehicleToTripOutcomeUnknownError,
    CreateTripOutcomeUnknownError,
    ASSIGN_VEHICLE_TO_TRIP_OUTCOME_UNKNOWN_RESPONSE,
    CREATE_TRIP_OUTCOME_UNKNOWN_RESPONSE,
} from "../dist/modules/trips/trips.errors.js";

test("HTTP error handler: known branches and unknown errors return the agreed responses", async () => {
    const fields = [{ field: "id", code: "REQUIRED" }];
    const cause = new Error("private database details");
    const cases = [
        [new CreateTripOutcomeUnknownError(cause), CREATE_TRIP_OUTCOME_UNKNOWN_RESPONSE],
        [new AssignVehicleToTripOutcomeUnknownError(cause), ASSIGN_VEHICLE_TO_TRIP_OUTCOME_UNKNOWN_RESPONSE],
        [new RequestValidationError(fields, []), {
            status: 400,
            body: { ...HTTP_ERRORS.VALIDATION_ERROR.body, fields },
        }],
        [Object.assign(new Error("parser details"), {
            code: "FST_ERR_CTP_INVALID_JSON_BODY",
        }), HTTP_ERRORS.INVALID_JSON],
        [cause, HTTP_ERRORS.INTERNAL_ERROR],
        [Object.assign(new Error("unknown error details"), {
            code: "UNRECOGNIZED_ERROR",
        }), HTTP_ERRORS.INTERNAL_ERROR],
    ];
    const app = Fastify();
    let currentError;
    app.setErrorHandler(handleHttpError);
    app.get("/error", async () => { throw currentError; });
    try {
        for (const [error, expected] of cases) {
            currentError = error;
            const response = await app.inject({ method: "GET", url: "/error" });
            assert.equal(response.statusCode, expected.status, error.name);
            assert.deepEqual(response.json(), expected.body, error.name);
        }
    } finally {
        await app.close();
    }
});
