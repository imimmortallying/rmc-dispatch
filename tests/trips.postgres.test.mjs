import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";
import pg from "pg";
import { createTrip } from "../dist/modules/trips/services/create-trip.js";
import { assignVehicleToTrip } from "../dist/modules/trips/services/assign-vehicle-to-trip.js";
import { selectRemainingVolume } from "../dist/modules/trips/trips.repository.js";
import { RemainingVolumeResultError } from "../dist/modules/trips/trips.errors.js";

// Explicit opt-in. A new schema contains all fixtures; existing tables are never used.
test("PostgreSQL: allocation, concurrency and assignment", { skip: process.env.RMC_TEST_POSTGRES !== "1" }, async t => {
    const schema = `rmc_test_${process.pid}_${Date.now()}`;
    const admin = new pg.Pool({ connectionTimeoutMillis: 3000 });
    const pool = new pg.Pool({
        options: `-c search_path=${schema} -c statement_timeout=10000`,
        application_name: schema, max: 6, connectionTimeoutMillis: 3000,
    });
    let schemaCreated = false;
    const input = {
        planned_volume_m3: 8,
        planned_loading_start_at: "2026-10-23T05:00:00Z",
        planned_site_arrival_at: "2026-10-23T06:00:00Z",
    };
    try {
        await admin.query(`CREATE SCHEMA ${schema}`); schemaCreated = true;
        // The existing migration explicitly qualifies two FKs with public.
        // Redirect only those references to this test's isolated schema.
        const migration = await readFile(new URL("../migrations/001_initial_core_schema.sql", import.meta.url), "utf8");
        await pool.query(migration.replaceAll("public.", `${schema}.`));
        const site = (await pool.query(`INSERT INTO construction_sites
            (name, address, latitude, longitude, standard_travel_time_minutes)
            VALUES ('test', 'test', 0, 0, 30) RETURNING id`)).rows[0].id;
        const order = (await pool.query(`INSERT INTO orders (order_number, customer_name, total_volume_m3)
            VALUES ('test', 'test', 1000) RETURNING id`)).rows[0].id;
        const mix = (await pool.query(`INSERT INTO mixes_catalog (b, f, w, p) VALUES (25, 100, 4, 4) RETURNING id`)).rows[0].id;
        const vehicle = (await pool.query(`INSERT INTO vehicles (plate_number, capacity_m3, vehicle_status)
            VALUES ('А123АА24', 8, 'operational') RETURNING id`)).rows[0].id;
        async function pour(total = "8.00", status = "PLANNED") {
            return (await pool.query(`INSERT INTO pour_jobs
                (order_id, site_id, concrete_mix_id, total_volume_m3, status, hold_reason, cancel_reason, abort_reason, planned_start_at)
                VALUES ($1,$2,$3,$4,$5,'test','test','test',now()) RETURNING id`, [order, site, mix, total, status])).rows[0].id;
        }
        async function make(pour_job_id, planned_volume_m3 = 8) {
            return createTrip(pool, { ...input, pour_job_id, planned_volume_m3 });
        }
        await t.test("generated allocation query returns a required object and rejects a missing pour", async () => {
            const id = await pour("10.00");
            const client = await pool.connect();
            try {
                await client.query("BEGIN");
                await client.query("SELECT id FROM pour_jobs WHERE id = $1 FOR UPDATE", [id]);
                assert.deepEqual(await selectRemainingVolume(client, id, 8), {
                    remaining_volume_m3: "10.00", fits: true,
                });
                await assert.rejects(
                    () => selectRemainingVolume(client, "9223372036854775807", 8),
                    RemainingVolumeResultError,
                );
            } finally {
                await client.query("ROLLBACK");
                client.release();
            }
        });
        await t.test("PAUSED accepts planning; terminal statuses refuse; exact remainder is allowed", async () => {
            const id = await pour("8.00", "PAUSED");
            const result = await make(id); assert.equal(result.ok, true);
            const saved = (await pool.query("SELECT * FROM trips WHERE id=$1", [result.trip.trip_id])).rows[0];
            assert.equal(saved.vehicle_id, null); assert.equal(saved.status, "PLANNED");
            assert.equal(saved.planned_volume_m3, "8.0");
            assert.deepEqual(await make(id, 2), { ok: false, code: "POUR_JOB_VOLUME_EXCEEDED", remainingVolumeM3: "0.00" });
            assert.deepEqual(await assignVehicleToTrip(pool, saved.id), { ok: false, code: "POUR_JOB_INVALID_STATUS" });
            for (const status of ["COMPLETED", "CANCELLED", "ABORTED"]) {
                assert.deepEqual(await make(await pour("8", status)), { ok: false, code: "POUR_JOB_INVALID_STATUS" });
            }
            assert.deepEqual(await make("9223372036854775807"), { ok: false, code: "NO_POUR_JOB_FOUND" });
        });
        await t.test("two concurrent creations cannot allocate the same remainder", async () => {
            const id = await pour();
            const results = await Promise.all([make(id), make(id)]);
            assert.equal(results.filter(r => r.ok).length, 1);
            assert.equal(results.find(r => !r.ok).code, "POUR_JOB_VOLUME_EXCEEDED");
            const saved = (await pool.query("SELECT count(*)::int AS count, sum(planned_volume_m3) AS total FROM trips WHERE pour_job_id=$1", [id])).rows[0];
            assert.deepEqual(saved, { count: 1, total: "8.0" });
        });
        await t.test("an error after INSERT rolls back the new trip in PostgreSQL", async () => {
            const id = await pour();
            await pool.query(`CREATE FUNCTION reject_test_trip() RETURNS trigger LANGUAGE plpgsql AS
                $$ BEGIN RAISE EXCEPTION 'test insert failure'; END $$`);
            await pool.query(`CREATE TRIGGER reject_test_trip AFTER INSERT ON trips
                FOR EACH ROW WHEN (NEW.pour_job_id = ${id}) EXECUTE FUNCTION reject_test_trip()`);
            try {
                await assert.rejects(() => make(id), error => error.code === "P0001");
                const saved = await pool.query("SELECT id FROM trips WHERE pour_job_id=$1", [id]);
                assert.equal(saved.rowCount, 0);
            } finally {
                await pool.query("DROP TRIGGER reject_test_trip ON trips");
                await pool.query("DROP FUNCTION reject_test_trip()");
            }
            // A subsequent request succeeds: the pool did not retain an aborted transaction.
            assert.equal((await make(id)).ok, true);
        });
        await t.test("allocation uses planned and actual volumes, excluding cancelled and failed", async () => {
            const id = await pour("40.50", "IN_PROGRESS");
            for (const status of ["PLANNED", "LOADING", "IN_TRANSIT_TO_SITE", "ARRIVED_AT_SITE", "UNLOADING", "RETURNING", "COMPLETED", "CANCELLED", "FAILED"]) {
                await pool.query(`INSERT INTO trips (pour_job_id, vehicle_id, planned_volume_m3, loaded_volume_m3,
                    status, fail_reason, planned_loading_start_at, planned_site_arrival_at)
                    VALUES ($1,$2,4,2,$3,'test',$4,$5)`, [id, vehicle, status, input.planned_loading_start_at, input.planned_site_arrival_at]);
            }
            // 2*4 planned + 5*2 actual = 18; remaining 22.50.
            assert.equal((await make(id)).ok, true);
            assert.equal((await make(id)).ok, true);
            assert.deepEqual(await make(id), { ok: false, code: "POUR_JOB_VOLUME_EXCEEDED", remainingVolumeM3: "6.50" });
        });
        // Clear only this schema's fixtures to make the single vehicle available again.
        await pool.query("DELETE FROM trips");
        await t.test("assignment still prevents two active trips from sharing a vehicle", async () => {
            const a = await make(await pour()); const b = await make(await pour());
            const results = await Promise.all([assignVehicleToTrip(pool, a.trip.trip_id), assignVehicleToTrip(pool, b.trip.trip_id)]);
            assert.equal(results.filter(r => r.ok).length, 1);
            assert.equal(results.find(r => !r.ok).code, "NO_AVAILABLE_VEHICLE");
            const assigned = (await pool.query("SELECT count(*)::int AS count FROM trips WHERE vehicle_id=$1", [vehicle])).rows[0];
            assert.equal(assigned.count, 1);
        });
        await pool.query("DELETE FROM trips");
        await t.test("two assignments to one trip preserve the first assignment", async () => {
            const created = await make(await pour());
            const results = await Promise.all([assignVehicleToTrip(pool, created.trip.trip_id), assignVehicleToTrip(pool, created.trip.trip_id)]);
            assert.equal(results.filter(r => r.ok).length, 1);
            assert.equal(results.find(r => !r.ok).code, "TRIP_ALREADY_ASSIGNED");
        });
        await t.test("assignment waits for an in-flight pause and then refuses", async () => {
            const id = await pour(); const created = await make(id);
            const blocker = await pool.connect();
            let assignment;
            try {
                await blocker.query("BEGIN");
                await blocker.query("UPDATE pour_jobs SET status='PAUSED', hold_reason='test' WHERE id=$1", [id]);
                assignment = assignVehicleToTrip(pool, created.trip.trip_id);
                // Observe a real lock wait before releasing the pausing transaction.
                let waiting = false;
                for (let attempt = 0; attempt < 100; attempt++) {
                    const r = await admin.query("SELECT 1 FROM pg_stat_activity WHERE application_name=$1 AND wait_event_type='Lock'", [schema]);
                    if (r.rowCount) { waiting = true; break; }
                    await setTimeout(20);
                }
                assert.ok(waiting, "Assignment must wait for the parent row lock");
                await blocker.query("COMMIT");
                assert.deepEqual(await assignment, { ok: false, code: "POUR_JOB_INVALID_STATUS" });
            } finally {
                await blocker.query("ROLLBACK"); blocker.release();
                if (assignment) await assignment;
            }
        });
    } finally {
        await pool.end();
        if (schemaCreated) await admin.query(`DROP SCHEMA ${schema} CASCADE`);
        await admin.end();
    }
});
