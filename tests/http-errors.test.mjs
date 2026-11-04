import assert from "node:assert/strict";
import test from "node:test";
import Fastify from "fastify";
import { handleHttpError } from "../dist/http/error-handler.js";
import { HTTP_ERRORS } from "../dist/http/errors.js";
import { HttpError } from "../dist/http/http-error.js";
import { RequestValidationError } from "../dist/http/validation/validation-error.js";
import {
    AssignVehicleToTripOutcomeUnknownError,
    CreateTripOutcomeUnknownError,
    ASSIGN_VEHICLE_TO_TRIP_OUTCOME_UNKNOWN_RESPONSE,
    CREATE_TRIP_OUTCOME_UNKNOWN_RESPONSE,
} from "../dist/modules/trips/trips.errors.js";

test("HTTP error handler: public exceptions, parser errors and fallback preserve responses", async () => {
    const fields = [{ field: "id", code: "REQUIRED" }];
    const cause = new Error("private database details");
    const moduleResponse = {
        status: 409,
        body: { code: "EXAMPLE_CONFLICT", message: "Операция временно недоступна", retry_after_seconds: 5 },
    };
    // Новый класс не регистрируется в общем обработчике.
    class ExampleModuleError extends HttpError {
        constructor() {
            super(moduleResponse, { cause });
            this.name = "ExampleModuleError";
        }
    }
    const moduleError = new ExampleModuleError();
    assert.equal(moduleError.cause, cause);
    const cases = [
        [moduleError, moduleResponse],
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
        [Object.assign(new Error("untrusted response"), {
            response: moduleResponse,
        }), HTTP_ERRORS.INTERNAL_ERROR],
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

test("HttpError: only integer error statuses from 400 to 599 are accepted", () => {
    const body = { code: "EXAMPLE_ERROR", message: "Ошибка" };
    for (const status of [1, 200, 399, 600, 500.5, NaN, Infinity]) {
        assert.throws(() => new HttpError({ status, body }), RangeError);
    }
    for (const status of [400, 599]) {
        const error = new HttpError({ status, body });
        assert.equal(error.response.status, status);
        assert.equal(error.response.body, body);
    }
});
