import assert from "node:assert/strict";
import test from "node:test";
import { QueryResultError } from "../dist/db/query-result.js";
import {
    selectAvailableVehicle, selectTripById, selectPourJobById,
    selectPourJobForAssignment, hasActiveTripForVehicle,
    assignVehicleQuery, insertTrip,
} from "../dist/modules/trips/trips.repository.js";

const clientReturning = (...rows) => ({ async query() { return { rows }; } });

test("repository: optional searches distinguish absence from invalid or duplicate rows", async () => {
    for (const select of [selectAvailableVehicle, selectTripById, selectPourJobById, selectPourJobForAssignment]) {
        assert.equal(await select(clientReturning(), "1"), undefined);
        if (select === selectPourJobById || select === selectPourJobForAssignment) {
            await assert.rejects(() => select(clientReturning({ id: null }), "1"), QueryResultError);
        }
        await assert.rejects(() => select(clientReturning({ id: "1" }, { id: "2" }), "1"), QueryResultError);
    }
    const trip = { id: "1", pour_job_id: "2", vehicle_id: null, status: "PLANNED", planned_volume_m3: "8.0" };
    assert.deepEqual(await selectTripById(clientReturning(trip), "1"), trip);
});

test("repository: active-trip check accepts false and rejects a missing result", async () => {
    for (const is_assigned of [true, false]) {
        assert.equal(await hasActiveTripForVehicle(clientReturning({ "is_assigned!": is_assigned }), "1"), is_assigned);
    }
    await assert.rejects(() => hasActiveTripForVehicle(clientReturning(), "1"), QueryResultError);
});

test("repository: assignment requires exactly one updated row from RETURNING", async () => {
    await assignVehicleQuery(clientReturning({ id: "2", vehicle_id: "1" }), "1", "2");
    for (const client of [clientReturning(), clientReturning({ id: "2", vehicle_id: "1" }, { id: "3", vehicle_id: "1" })]) {
        await assert.rejects(() => assignVehicleQuery(client, "1", "2"), QueryResultError);
    }
});

test("repository: INSERT validates returned values before the service constructs a response", async () => {
    const input = {
        pour_job_id: "1", planned_volume_m3: 8,
        planned_loading_start_at: "2026-10-30T05:00:00Z",
        planned_site_arrival_at: "2026-10-30T06:00:00Z",
    };
    const created = {
        id: "2", pour_job_id: "1", status: "PLANNED", vehicle_id: null, planned_volume_m3: 8,
        planned_loading_start_at: new Date(input.planned_loading_start_at),
        planned_site_arrival_at: new Date(input.planned_site_arrival_at),
    };
    assert.deepEqual(await insertTrip(clientReturning(created), input), created);
    await assert.rejects(() => insertTrip(clientReturning(), input), QueryResultError);
    for (const change of [
        { planned_volume_m3: null }, { planned_volume_m3: 6 },
        { status: "LOADING" }, { vehicle_id: "4" },
    ]) {
        await assert.rejects(() => insertTrip(clientReturning({ ...created, ...change }), input), QueryResultError);
    }
});
