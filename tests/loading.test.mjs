import assert from "node:assert/strict";
import test from "node:test";
import { buildApp } from "../dist/app.js";
import { acceptTripLoading } from "../dist/modules/trips/services/accept-trip-loading.js";
import { startTripLoading } from "../dist/modules/trips/services/start-trip-loading.js";
import { finishTripLoading } from "../dist/modules/trips/services/finish-trip-loading.js";
import { LOADING_FAILURE_RESPONSES, LoadingOutcomeUnknownError } from "../dist/modules/trips/loading.errors.js";
import { QueryResultError } from "../dist/db/query-result.js";
import { RollbackError } from "../dist/db/rollback.js";

const tripId = "9223372036854775807";
const vehicleId = "9223372036854775806";
const rows = (...rows) => ({ rows });
const begin = { sql: /BEGIN ISOLATION LEVEL READ COMMITTED/ };
const lock = { sql: /pg_advisory_xact_lock\(72401, 1\)/, result: rows({ pg_advisory_xact_lock: "" }) };
const rollback = { sql: /^ROLLBACK$/ };
const planned = {
    id: tripId, pour_job_id: "1", vehicle_id: vehicleId, status: "PLANNED",
    planned_volume_m3: 8, planned_loading_start_at: new Date("2020-01-01Z"),
    actual_loading_start_at: null,
};
const loading = { ...planned, status: "LOADING" };
const started = { ...loading, actual_loading_start_at: new Date("2020-01-01Z") };
const parent = (status = "PLANNED") => ({
    sql: /FROM pour_jobs[\s\S]*FOR UPDATE/,
    result: rows({ id: "1", status }),
});
const trip = value => ({ sql: /FROM trips[\s\S]*FOR UPDATE/, params: [tripId], result: rows(value) });
const vehicle = (status = "operational") => ({
    sql: /FROM vehicles[\s\S]*FOR UPDATE/, params: [vehicleId],
    result: rows({ id: vehicleId, vehicle_status: status }),
});
const queue = (first_trip_id = tripId, post_busy = false) => ({
    sql: /ORDER BY planned_loading_start_at, id/, result: rows({ first_trip_id, post_busy }),
});
function scriptedPool(steps) {
    const releases = [];
    return {
        pool: { async connect() {
            return {
                async query(sql, params) {
                    const step = steps.shift();
                    assert.ok(step, `Unexpected SQL: ${sql}`);
                    assert.match(sql, step.sql);
                    if (step.params) assert.deepEqual(params, step.params);
                    if (step.error) throw step.error;
                    return typeof step.result === "function" ? step.result(params) : step.result ?? rows();
                },
                release(destroy) { releases.push(destroy); },
            };
        } },
        verify(destroy = false) {
            assert.equal(steps.length, 0);
            assert.deepEqual(releases, [destroy]);
        },
    };
}
function successSteps(operation, commitError) {
    const steps = [begin, parent(), trip(operation === "accept" ? planned : operation === "start" ? loading : started)];
    if (operation !== "finish") steps.push(vehicle());
    steps.push(lock);
    if (operation === "accept") steps.push(queue(), { sql: /UPDATE trips/, result: rows({ id: tripId }) });
    if (operation === "start") {
        let startedAt;
        steps.push({ sql: /UPDATE trips/, result(params) {
            startedAt = params[0];
            assert.equal(params[1], tripId);
            assert.equal(new Date(startedAt).toISOString(), startedAt);
            return rows({ actual_loading_start_at: new Date(startedAt) });
        } }, { sql: /UPDATE pour_jobs/, result(params) {
            assert.deepEqual(params, [startedAt, "1"]);
            return rows({ id: "1" });
        } });
    }
    if (operation === "finish") steps.push({ sql: /UPDATE trips/, result(params) {
        assert.equal(params[0], 6); assert.equal(params[2], tripId);
        return rows({ loaded_volume_m3: 6, actual_departure_at: new Date(params[1]) });
    } });
    return [...steps, { sql: /^COMMIT$/, error: commitError }];
}
const operations = {
    accept: pool => acceptTripLoading(pool, tripId),
    start: pool => startTripLoading(pool, tripId),
    finish: pool => finishTripLoading(pool, { trip_id: tripId, loaded_volume_m3: 6 }),
};

test("РБУ: успешные HTTP-ответы, BIGINT и одинаковое время начала рейса и заливки", async () => {
    const app = buildApp(); app.log.level = "silent";
    try {
        await app.ready();
        for (const operation of Object.keys(operations)) {
            const mock = scriptedPool(successSteps(operation));
            app.pg.pool.connect = mock.pool.connect;
            const response = await app.inject({
                method: "POST", url: `/trips/loading/${operation}`,
                payload: { trip_id: tripId, ...(operation === "finish" ? { loaded_volume_m3: 6 } : {}) },
            });
            assert.equal(response.statusCode, 200);
            const body = response.json();
            assert.equal(body.trip_id, tripId); assert.equal(body.vehicle_id, vehicleId);
            assert.equal(body.status, operation === "finish" ? "IN_TRANSIT_TO_SITE" : "LOADING");
            if (operation === "accept") assert.equal(body.actual_loading_start_at, null);
            if (operation === "start") assert.equal(new Date(body.actual_loading_start_at).toISOString(), body.actual_loading_start_at);
            if (operation === "finish") {
                assert.equal(body.loaded_volume_m3, 6);
                assert.equal(new Date(body.actual_departure_at).toISOString(), body.actual_departure_at);
            }
            mock.verify();
        }
    } finally { await app.close(); }
});

const refusals = [
    ...Object.keys(operations).flatMap(operation => [
        [operation, [parent(), { sql: /FROM trips/, result: rows() }], "NO_TRIP_FOUND"],
        [operation, [parent(), trip({ ...planned, status: "COMPLETED" })], "TRIP_INVALID_STATUS"],
    ]),
    ["accept", [parent(), trip({ ...planned, vehicle_id: null })], "TRIP_HAS_NO_VEHICLE"],
    ["accept", [parent(), trip(planned), vehicle("maintenance")], "VEHICLE_NOT_OPERATIONAL"],
    ["accept", [parent("PAUSED"), trip(planned), vehicle()], "POUR_JOB_INVALID_STATUS"],
    ["accept", [parent(), trip(planned), vehicle(), lock, queue("4", true)], "TRIP_NOT_FIRST_IN_QUEUE"],
    ["accept", [parent(), trip({ ...planned, planned_loading_start_at: new Date("9999-01-01Z") }), vehicle(), lock, queue()], "TRIP_LOADING_NOT_DUE"],
    ["accept", [parent(), trip(planned), vehicle(), lock, queue(tripId, true)], "LOADING_POST_BUSY"],
    ["start", [parent(), trip(started)], "TRIP_LOADING_ALREADY_STARTED"],
    ["start", [parent(), trip({ ...loading, vehicle_id: null })], "TRIP_HAS_NO_VEHICLE"],
    ["start", [parent(), trip(loading), vehicle("out_of_service")], "VEHICLE_NOT_OPERATIONAL"],
    ["start", [parent("PAUSED"), trip(loading), vehicle()], "POUR_JOB_INVALID_STATUS"],
    ["finish", [parent(), trip(loading)], "TRIP_LOADING_NOT_STARTED"],
    ["finish", [parent(), trip({ ...started, vehicle_id: null })], "TRIP_HAS_NO_VEHICLE"],
    ["finish", [parent(), trip({ ...started, planned_volume_m3: 4 })], "LOADED_VOLUME_EXCEEDS_PLANNED"],
];
test("РБУ: каждый бизнес-отказ по HTTP откатывает транзакцию до записи", async () => {
    const app = buildApp(); app.log.level = "silent";
    try {
        await app.ready();
        for (const [operation, steps, code] of refusals) {
            const mock = scriptedPool([begin, ...steps, rollback]);
            app.pg.pool.connect = mock.pool.connect;
            const response = await app.inject({
                method: "POST", url: `/trips/loading/${operation}`,
                payload: { trip_id: tripId, ...(operation === "finish" ? { loaded_volume_m3: 6 } : {}) },
            });
            assert.equal(response.statusCode, LOADING_FAILURE_RESPONSES[code].status, code);
            assert.deepEqual(response.json(), LOADING_FAILURE_RESPONSES[code].body);
            mock.verify();
        }
    } finally { await app.close(); }
});

test("РБУ: валидация ID, объёма и JSON выполняется до обращения к БД", async () => {
    const app = buildApp(); app.log.level = "silent";
    try {
        await app.ready();
        app.pg.pool.connect = () => assert.fail("Некорректный запрос дошёл до БД");
        for (const operation of Object.keys(operations)) {
            const valid = { trip_id: tripId, ...(operation === "finish" ? { loaded_volume_m3: 6 } : {}) };
            const invalid = [{}, ...["0", "01", "-1", "9223372036854775808"].map(trip_id => ({ ...valid, trip_id }))];
            if (operation === "finish") invalid.push(...[0, 3, 10, 2.5, null].map(loaded_volume_m3 => ({ ...valid, loaded_volume_m3 })), { trip_id: tripId });
            for (const payload of invalid) {
                const response = await app.inject({ method: "POST", url: `/trips/loading/${operation}`, payload });
                assert.equal(response.statusCode, 400);
                assert.equal(response.json().code, "VALIDATION_ERROR");
            }
            const broken = await app.inject({ method: "POST", url: `/trips/loading/${operation}`, headers: { "content-type": "application/json" }, payload: "{" });
            assert.equal(broken.statusCode, 400); assert.equal(broken.json().code, "INVALID_JSON");
        }
    } finally { await app.close(); }
});

test("РБУ: неизвестный COMMIT не повторяется и не откатывается; HTTP сообщает этап", async () => {
    const app = buildApp(); app.log.level = "silent";
    try {
        await app.ready();
        for (const [operation, run] of Object.entries(operations)) {
            const error = new Error("lost commit response");
            const mock = scriptedPool(successSteps(operation, error));
            await assert.rejects(() => run(mock.pool), e => e instanceof LoadingOutcomeUnknownError && e.cause === error);
            mock.verify(true);
            const httpMock = scriptedPool(successSteps(operation, error));
            app.pg.pool.connect = httpMock.pool.connect;
            const response = await app.inject({ method: "POST", url: `/trips/loading/${operation}`, payload: { trip_id: tripId, loaded_volume_m3: 6 } });
            assert.equal(response.statusCode, 500);
            assert.equal(response.json().code, `LOADING_${operation.toUpperCase()}_OUTCOME_UNKNOWN`);
            httpMock.verify(true);
        }
    } finally { await app.close(); }
});

test("РБУ: ошибки SQL и отката освобождают соединение ровно один раз", async () => {
    const error = new Error("SQL failure"); const rollbackError = new Error("rollback failure");
    for (const run of Object.values(operations)) {
        for (const failedRollback of [false, true]) {
            const mock = scriptedPool([begin, { sql: /FROM pour_jobs/, error }, { ...rollback, error: failedRollback ? rollbackError : undefined }]);
            await assert.rejects(() => run(mock.pool), e => failedRollback ? e instanceof AggregateError && e.errors[0] === error && e.errors[1].cause === rollbackError : e === error);
            mock.verify(failedRollback);
        }
        const mock = scriptedPool([begin, parent(), { sql: /FROM trips/, result: rows() }, { ...rollback, error: rollbackError }]);
        await assert.rejects(() => run(mock.pool), RollbackError); mock.verify(true);
        await assert.rejects(() => run({ async connect() { throw error; } }), e => e === error);
    }
});

test("РБУ: нарушенные результаты repository не превращаются в бизнес-отказ", async () => {
    for (const change of [{ planned_volume_m3: null }, { vehicle_id: undefined }, { planned_loading_start_at: null }]) {
        const mock = scriptedPool([begin, parent(), trip({ ...planned, ...change }), rollback]);
        await assert.rejects(() => acceptTripLoading(mock.pool, tripId), QueryResultError); mock.verify();
    }
    const mismatch = scriptedPool([begin, parent(), trip({ ...planned, pour_job_id: "2" }), rollback]);
    await assert.rejects(() => acceptTripLoading(mismatch.pool, tripId), QueryResultError); mismatch.verify();
    const missingUpdate = successSteps("accept");
    missingUpdate[6] = { sql: /UPDATE trips/, result: rows() }; missingUpdate[7] = rollback;
    const mock = scriptedPool(missingUpdate);
    await assert.rejects(() => acceptTripLoading(mock.pool, tripId), QueryResultError); mock.verify();
});
