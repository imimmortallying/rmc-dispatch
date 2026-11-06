import assert from "node:assert/strict";
import test from "node:test";
import { buildApp } from "../dist/app.js";
import { createTrip } from "../dist/modules/trips/services/create-trip.js";
import { assignVehicleToTrip } from "../dist/modules/trips/services/assign-vehicle-to-trip.js";
import {
    ASSIGN_VEHICLE_TO_TRIP_FAILURE_RESPONSES,
    ASSIGN_VEHICLE_TO_TRIP_OUTCOME_UNKNOWN_RESPONSE,
    CREATE_TRIP_FAILURE_RESPONSES,
    CreateTripOutcomeUnknownError,
    RemainingVolumeResultError,
} from "../dist/modules/trips/trips.errors.js";
import { HTTP_ERRORS } from "../dist/http/errors.js";
import { RollbackError } from "../dist/db/rollback.js";

const input = {
    pour_job_id: "1", planned_volume_m3: 8,
    planned_loading_start_at: "2026-10-23T12:00:00+07:00",
    planned_site_arrival_at: "2026-10-23T13:00:00+07:00",
};
const rows = (...values) => ({ rows: values, rowCount: values.length });
const createdRow = id => ({
    id,
    pour_job_id: input.pour_job_id,
    status: "PLANNED",
    vehicle_id: null,
    planned_volume_m3: input.planned_volume_m3,
    planned_loading_start_at: new Date(input.planned_loading_start_at),
    planned_site_arrival_at: new Date(input.planned_site_arrival_at),
});
function scriptedPool(steps) {
    const releases = [];
    const pool = { async connect() {
        return { async query(sql, params) {
            const step = steps.shift();
            assert.ok(step, `Unexpected SQL: ${sql}`);
            assert.match(sql, step.sql);
            if (step.params) assert.deepEqual(params, step.params);
            if (step.error) throw step.error;
            return step.result ?? rows();
        }, release(destroy) { releases.push(destroy); } };
    } };
    return { pool, verify(destroy = false) { assert.equal(steps.length, 0); assert.deepEqual(releases, [destroy]); } };
}
const begin = { sql: /BEGIN ISOLATION LEVEL READ COMMITTED/ };
const parent = status => ({ sql: /FROM pour_jobs\s+WHERE id = \$1\s+FOR UPDATE/s, params: ["1"], result: rows({ id: "1", status }) });
const allocation = fits => ({ sql: /remaining_volume_m3 >= \$1::numeric/, params: [8, "1"], result: rows({ remaining_volume_m3: "8.00", fits }) });

test("create: exact remainder, PAUSED planning, UTC dates, no vehicle lookup", async () => {
    const mock = scriptedPool([begin, parent("PAUSED"), allocation(true), {
        sql: /INSERT INTO trips[\s\S]*'PLANNED',\s*NULL/i,
        params: ["1", 8, "2026-10-23T05:00:00.000Z", "2026-10-23T06:00:00.000Z"],
        result: rows(createdRow("9223372036854775807")),
    }, { sql: /COMMIT/ }]);
    const result = await createTrip(mock.pool, input);
    assert.equal(result.ok, true);
    assert.equal(result.trip.trip_id, "9223372036854775807");
    assert.equal(result.trip.vehicle_id, null);
    assert.equal(result.trip.status, "PLANNED");
    mock.verify();
});

test("create: business refusals roll back before returning", async () => {
    for (const [steps, expected] of [
        [[{ sql: /FROM pour_jobs/, result: rows() }], { ok: false, code: "NO_POUR_JOB_FOUND" }],
        ...["COMPLETED", "CANCELLED", "ABORTED"].map(status => [[parent(status)], { ok: false, code: "POUR_JOB_INVALID_STATUS" }]),
        [[parent("IN_PROGRESS"), allocation(false)], { ok: false, code: "POUR_JOB_VOLUME_EXCEEDED", remainingVolumeM3: "8.00" }],
    ]) {
        const mock = scriptedPool([begin, ...steps, { sql: /ROLLBACK/ }]);
        assert.deepEqual(await createTrip(mock.pool, input), expected);
        mock.verify();
    }
});

test("create: invalid schedule does not acquire a client", async () => {
    const pool = { connect() { assert.fail("No database call expected"); } };
    for (const at of [input.planned_loading_start_at, "2026-10-23T04:00:00Z", "invalid"]) {
        assert.deepEqual(await createTrip(pool, { ...input, planned_site_arrival_at: at }), { ok: false, code: "TRIP_INVALID_SCHEDULE" });
    }
});

test("create: invalid allocation results are technical errors and roll back without INSERT", async () => {
    const valid = { remaining_volume_m3: "8.00", fits: true };
    for (const result of [
        rows(),
        rows({ remaining_volume_m3: null, fits: null }),
        rows({ remaining_volume_m3: "8.00", fits: null }),
        rows({ remaining_volume_m3: null, fits: false }),
        rows({ remaining_volume_m3: "8.00", fits: "false" }),
        rows(valid, valid),
    ]) {
        const mock = scriptedPool([begin, parent("PLANNED"), {
            ...allocation(true), result,
        }, { sql: /ROLLBACK/ }]);
        await assert.rejects(() => createTrip(mock.pool, input), RemainingVolumeResultError);
        mock.verify();
    }
});

test("create: SQL, rollback and commit failures release once without retries", async () => {
    const sqlError = new Error("SQL failure");
    const rollbackError = new Error("rollback failure");
    const cases = [
        [[begin, { sql: /FROM pour_jobs/, error: sqlError }, { sql: /ROLLBACK/ }], e => e === sqlError, false],
        [[begin, { sql: /FROM pour_jobs/, error: sqlError }, { sql: /ROLLBACK/, error: rollbackError }], e => e instanceof AggregateError && e.errors[0] === sqlError && e.errors[1].cause === rollbackError, true],
        [[begin, { sql: /FROM pour_jobs/, result: rows() }, { sql: /ROLLBACK/, error: rollbackError }], RollbackError, true],
        [[begin, parent("PLANNED"), allocation(true), { sql: /INSERT/, result: rows(createdRow("2")) }, { sql: /COMMIT/, error: sqlError }], e => e instanceof CreateTripOutcomeUnknownError && e.cause === sqlError, true],
        [[begin, parent("PLANNED"), allocation(true), { sql: /INSERT/, error: sqlError }, { sql: /ROLLBACK/ }], e => e === sqlError, false],
    ];
    for (const [steps, error, destroy] of cases) {
        const mock = scriptedPool(steps);
        await assert.rejects(() => createTrip(mock.pool, input), error);
        mock.verify(destroy);
    }
    await assert.rejects(() => createTrip({ async connect() { throw sqlError; } }, input), e => e === sqlError);
});

test("assignment: parent lock precedes trip lock; PAUSED denies before selecting a vehicle", async () => {
    const mock = scriptedPool([begin,
        { sql: /FROM pour_jobs[\s\S]*SELECT pour_job_id[\s\S]*FOR UPDATE/, result: rows({ id: "1", status: "PAUSED" }) },
        { sql: /FROM trips[\s\S]*FOR UPDATE/, result: rows({ id: "2", pour_job_id: "1", status: "PLANNED", vehicle_id: null, planned_volume_m3: "8.0" }) },
        { sql: /ROLLBACK/ },
    ]);
    assert.deepEqual(await assignVehicleToTrip(mock.pool, "2"), { ok: false, code: "POUR_JOB_INVALID_STATUS" });
    mock.verify();
});

test("HTTP: validation, creation, volume refusal and unknown commit", async () => {
    const app = buildApp(); app.log.level = "silent";
    try {
        await app.ready();
        app.pg.pool.connect = async () => assert.fail("Invalid body reached database");
        for (const payload of [{}, { ...input, pour_job_id: "9223372036854775808" },
            { ...input, planned_volume_m3: 3 }, { ...input, planned_volume_m3: 10 },
            { ...input, planned_loading_start_at: "tomorrow" },
            { ...input, planned_site_arrival_at: "2026-10-23T13:00:00" }]) {
            const r = await app.inject({ method: "POST", url: "/trips", payload });
            assert.equal(r.statusCode, 400); assert.equal(r.json().code, "VALIDATION_ERROR");
        }
        const schedule = await app.inject({ method: "POST", url: "/trips", payload: { ...input, planned_site_arrival_at: input.planned_loading_start_at } });
        assert.equal(schedule.statusCode, 400); assert.equal(schedule.json().code, "TRIP_INVALID_SCHEDULE");
        const success = scriptedPool([begin, parent("PAUSED"), allocation(true), { sql: /INSERT/, result: rows(createdRow("42")) }, { sql: /COMMIT/ }]);
        app.pg.pool.connect = success.pool.connect;
        const r = await app.inject({ method: "POST", url: "/trips", payload: { ...input, extra: true } });
        assert.equal(r.statusCode, 201);
        assert.deepEqual(r.json(), { ...input, trip_id: "42", vehicle_id: null, status: "PLANNED", planned_loading_start_at: "2026-10-23T05:00:00.000Z", planned_site_arrival_at: "2026-10-23T06:00:00.000Z" });
        success.verify();
        const insufficient = scriptedPool([begin, parent("PLANNED"), allocation(false), { sql: /ROLLBACK/ }]);
        app.pg.pool.connect = insufficient.pool.connect;
        const refusal = await app.inject({ method: "POST", url: "/trips", payload: input });
        assert.equal(refusal.statusCode, 409); assert.equal(refusal.json().remaining_volume_m3, "8.00"); insufficient.verify();
        const unknown = scriptedPool([begin, parent("PLANNED"), allocation(true), { sql: /INSERT/, result: rows(createdRow("43")) }, { sql: /COMMIT/, error: new Error("lost response") }]);
        app.pg.pool.connect = unknown.pool.connect;
        const failed = await app.inject({ method: "POST", url: "/trips", payload: input });
        assert.equal(failed.statusCode, 500); assert.equal(failed.json().code, "TRIP_CREATION_OUTCOME_UNKNOWN"); unknown.verify(true);
    } finally { await app.close(); }
});

test("HTTP: both routes preserve validation, invalid JSON and internal error responses", async () => {
    const app = buildApp(); app.log.level = "silent";
    try {
        await app.ready();
        for (const [url, payload] of [["/trips", input], ["/trips/assign", { trip_id: "2" }]]) {
            app.pg.pool.connect = async () => assert.fail("Invalid body reached database");
            const invalid = await app.inject({ method: "POST", url, payload: {} });
            assert.equal(invalid.statusCode, 400);
            assert.deepEqual(invalid.json(), {
                ...HTTP_ERRORS.VALIDATION_ERROR.body,
                fields: [{ field: url === "/trips" ? "pour_job_id" : "trip_id", code: "REQUIRED" }],
            });
            const broken = await app.inject({ method: "POST", url, payload: "{", headers: { "content-type": "application/json" } });
            assert.equal(broken.statusCode, 400);
            assert.deepEqual(broken.json(), HTTP_ERRORS.INVALID_JSON.body);
            app.pg.pool.connect = async () => { throw new Error("private database details"); };
            const internal = await app.inject({ method: "POST", url, payload });
            assert.equal(internal.statusCode, 500);
            assert.deepEqual(internal.json(), HTTP_ERRORS.INTERNAL_ERROR.body);
        }
    } finally { await app.close(); }
});

test("HTTP: every business refusal preserves its body and the remaining volume", async () => {
    const app = buildApp(); app.log.level = "silent";
    const plannedTrip = { id: "2", pour_job_id: "1", status: "PLANNED", vehicle_id: null, planned_volume_m3: "8.0" };
    const assignmentParent = status => ({ sql: /FROM pour_jobs/, result: rows({ id: "1", status }) });
    const trip = value => ({ sql: /FROM trips/, result: rows(value) });
    const cases = [
        ["/trips", input, [parent("COMPLETED")], CREATE_TRIP_FAILURE_RESPONSES.POUR_JOB_INVALID_STATUS],
        ["/trips", input, [{ sql: /FROM pour_jobs/, result: rows() }], CREATE_TRIP_FAILURE_RESPONSES.NO_POUR_JOB_FOUND],
        ["/trips", input, [parent("PLANNED"), allocation(false)], {
            status: 409, body: { ...CREATE_TRIP_FAILURE_RESPONSES.POUR_JOB_VOLUME_EXCEEDED.body, remaining_volume_m3: "8.00" },
        }],
        ["/trips/assign", { trip_id: "2" }, [assignmentParent("PLANNED"), { sql: /FROM trips/, result: rows() }], ASSIGN_VEHICLE_TO_TRIP_FAILURE_RESPONSES.NO_TRIP_FOUND],
        ["/trips/assign", { trip_id: "2" }, [assignmentParent("PLANNED"), trip({ ...plannedTrip, status: "LOADING" })], ASSIGN_VEHICLE_TO_TRIP_FAILURE_RESPONSES.TRIP_INVALID_STATUS],
        ["/trips/assign", { trip_id: "2" }, [assignmentParent("PLANNED"), trip({ ...plannedTrip, vehicle_id: "7" })], ASSIGN_VEHICLE_TO_TRIP_FAILURE_RESPONSES.TRIP_ALREADY_ASSIGNED],
        ["/trips/assign", { trip_id: "2" }, [assignmentParent("PAUSED"), trip(plannedTrip)], ASSIGN_VEHICLE_TO_TRIP_FAILURE_RESPONSES.POUR_JOB_INVALID_STATUS],
        ["/trips/assign", { trip_id: "2" }, [assignmentParent("PLANNED"), trip(plannedTrip), { sql: /FROM vehicles/, result: rows() }], ASSIGN_VEHICLE_TO_TRIP_FAILURE_RESPONSES.NO_AVAILABLE_VEHICLE],
    ];
    try {
        await app.ready();
        for (const [url, payload, steps, expected] of cases) {
            const mock = scriptedPool([begin, ...steps, { sql: /ROLLBACK/ }]);
            app.pg.pool.connect = mock.pool.connect;
            const response = await app.inject({ method: "POST", url, payload });
            assert.equal(response.statusCode, expected.status);
            assert.deepEqual(response.json(), expected.body);
            mock.verify();
        }
        const schedule = await app.inject({ method: "POST", url: "/trips", payload: { ...input, planned_site_arrival_at: input.planned_loading_start_at } });
        assert.equal(schedule.statusCode, 400);
        assert.deepEqual(schedule.json(), CREATE_TRIP_FAILURE_RESPONSES.TRIP_INVALID_SCHEDULE.body);
    } finally { await app.close(); }
});

test("HTTP: assignment preserves BIGINT strings and unknown commit responses", async () => {
    const app = buildApp(); app.log.level = "silent";
    const tripId = "9223372036854775807";
    const vehicleId = "9223372036854775806";
    try {
        await app.ready();
        for (const commitError of [undefined, new Error("lost commit response")]) {
            const mock = scriptedPool([begin,
                { sql: /FROM pour_jobs/, result: rows({ id: "1", status: "PLANNED" }) },
                { sql: /FROM trips/, result: rows({ id: tripId, pour_job_id: "1", status: "PLANNED", vehicle_id: null, planned_volume_m3: "8.0" }) },
                { sql: /FROM vehicles/, result: rows({ id: vehicleId }) },
                { sql: /SELECT EXISTS/, result: rows({ is_assigned: false }) },
                { sql: /pg_advisory_xact_lock/, result: rows({ pg_advisory_xact_lock: "" }) },
                { sql: /UPDATE trips/, result: rows({ id: tripId, vehicle_id: vehicleId }) },
                { sql: /COMMIT/, error: commitError },
            ]);
            app.pg.pool.connect = mock.pool.connect;
            const response = await app.inject({ method: "POST", url: "/trips/assign", payload: { trip_id: tripId } });
            assert.equal(response.statusCode, commitError ? 500 : 200);
            assert.deepEqual(response.json(), commitError ? ASSIGN_VEHICLE_TO_TRIP_OUTCOME_UNKNOWN_RESPONSE.body : { trip_id: tripId, vehicle_id: vehicleId });
            mock.verify(Boolean(commitError));
        }
    } finally { await app.close(); }
});
