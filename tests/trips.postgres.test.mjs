import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { setTimeout } from "node:timers/promises";
import pg from "pg";
import { createTrip } from "../dist/modules/trips/services/create-trip.js";
import { assignVehicleToTrip } from "../dist/modules/trips/services/assign-vehicle-to-trip.js";
import { acceptTripLoading } from "../dist/modules/trips/services/accept-trip-loading.js";
import { startTripLoading } from "../dist/modules/trips/services/start-trip-loading.js";
import { finishTripLoading } from "../dist/modules/trips/services/finish-trip-loading.js";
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
        // Штатный цикл РБУ использует ту же изолированную схему.
        await pool.query("DELETE FROM trips");
        const vehicle2 = (await pool.query(`INSERT INTO vehicles (plate_number, capacity_m3, vehicle_status)
            VALUES ('А124АА24', 8, 'operational') RETURNING id`)).rows[0].id;
        async function queued(pourId, vehicleId = vehicle, at = input.planned_loading_start_at) {
            const created = await make(pourId);
            assert.equal(created.ok, true);
            const id = created.trip.trip_id;
            await pool.query("UPDATE trips SET vehicle_id=$1, planned_loading_start_at=$2 WHERE id=$3", [vehicleId, at, id]);
            return id;
        }
        const finish = (id, volume = 8) => finishTripLoading(pool, { trip_id: id, loaded_volume_m3: volume });
        const savedTrip = async id => (await pool.query("SELECT * FROM trips WHERE id=$1", [id])).rows[0];
        async function waitForLocks(count = 1) {
            for (let attempt = 0; attempt < 100; attempt++) {
                const result = await admin.query("SELECT count(*)::int AS count FROM pg_stat_activity WHERE application_name=$1 AND wait_event_type='Lock'", [schema]);
                if (result.rows[0].count >= count) return;
                await setTimeout(20);
            }
            assert.fail(`Ожидалось ${count} ожидающих блокировку транзакций`);
        }
        await t.test("РБУ: полный цикл, повторные вызовы, недогруз и начало следующего рейса", async () => {
            const pourId = await pour("16");
            const a = await queued(pourId); const b = await queued(pourId, vehicle2);
            assert.equal((await acceptTripLoading(pool, a)).ok, true);
            assert.equal((await savedTrip(a)).actual_loading_start_at, null);
            assert.equal((await pool.query("SELECT status, started_at FROM pour_jobs WHERE id=$1", [pourId])).rows[0].status, "PLANNED");
            assert.deepEqual(await acceptTripLoading(pool, a), { ok: false, code: "TRIP_INVALID_STATUS" });
            assert.deepEqual(await acceptTripLoading(pool, b), { ok: false, code: "LOADING_POST_BUSY" });
            assert.deepEqual(await finish(a), { ok: false, code: "TRIP_LOADING_NOT_STARTED" });
            assert.equal((await startTripLoading(pool, a)).ok, true);
            const firstStart = (await savedTrip(a)).actual_loading_start_at;
            const job = (await pool.query("SELECT status, started_at FROM pour_jobs WHERE id=$1", [pourId])).rows[0];
            assert.equal(job.status, "IN_PROGRESS"); assert.deepEqual(job.started_at, firstStart);
            assert.deepEqual(await startTripLoading(pool, a), { ok: false, code: "TRIP_LOADING_ALREADY_STARTED" });
            const result = await finish(a, 6); assert.equal(result.ok, true);
            const saved = await savedTrip(a);
            assert.equal(saved.status, "IN_TRANSIT_TO_SITE"); assert.equal(saved.loaded_volume_m3, "6.0");
            assert.equal(saved.vehicle_id, vehicle); assert.ok(saved.actual_departure_at >= firstStart);
            assert.deepEqual(await finish(a, 8), { ok: false, code: "TRIP_INVALID_STATUS" });
            assert.equal((await make(pourId, 2)).ok, true, "Недогруз освобождает 2 м³ для планирования");
            assert.equal((await acceptTripLoading(pool, b)).ok, true);
            assert.equal((await startTripLoading(pool, b)).ok, true);
            assert.deepEqual((await pool.query("SELECT started_at FROM pour_jobs WHERE id=$1", [pourId])).rows[0].started_at, firstStart);
            await pool.query("UPDATE vehicles SET vehicle_status='maintenance' WHERE id=$1", [vehicle2]);
            await pool.query("UPDATE pour_jobs SET status='PAUSED', hold_reason='test' WHERE id=$1", [pourId]);
            assert.equal((await finish(b)).ok, true, "Завершение фиксирует факт даже после паузы и поломки");
            await pool.query("UPDATE vehicles SET vehicle_status='operational' WHERE id=$1", [vehicle2]);
        });
        await pool.query("DELETE FROM trips");
        await t.test("РБУ: очередь по времени и ID; рейсы без машины не включаются; досрочный приём запрещён", async () => {
            const p = await pour("32");
            await make(p); // Рейс без машины имеет меньший ID и не мешает очереди.
            const a = await queued(p); const b = await queued(p, vehicle2);
            assert.deepEqual(await acceptTripLoading(pool, b), { ok: false, code: "TRIP_NOT_FIRST_IN_QUEUE" });
            await pool.query("UPDATE trips SET planned_loading_start_at='2026-10-22T05:00:00Z' WHERE id=$1", [b]);
            assert.deepEqual(await acceptTripLoading(pool, a), { ok: false, code: "TRIP_NOT_FIRST_IN_QUEUE" });
            await pool.query("UPDATE trips SET planned_loading_start_at='9999-01-01T00:00:00Z' WHERE vehicle_id IS NOT NULL");
            assert.deepEqual(await acceptTripLoading(pool, a), { ok: false, code: "TRIP_LOADING_NOT_DUE" });
            assert.equal((await savedTrip(a)).status, "PLANNED");
            await pool.query("UPDATE vehicles SET vehicle_status='maintenance' WHERE id=$1", [vehicle]);
            assert.deepEqual(await acceptTripLoading(pool, a), { ok: false, code: "VEHICLE_NOT_OPERATIONAL" });
            await pool.query("UPDATE vehicles SET vehicle_status='operational' WHERE id=$1", [vehicle]);
            await pool.query("UPDATE pour_jobs SET status='PAUSED', hold_reason='test' WHERE id=$1", [p]);
            assert.deepEqual(await acceptTripLoading(pool, a), { ok: false, code: "POUR_JOB_INVALID_STATUS" });
        });
        await pool.query("DELETE FROM trips");
        await t.test("РБУ: конкурентное принятие одного и разных рейсов оставляет одного владельца поста", async () => {
            const a = await queued(await pour()); const b = await queued(await pour(), vehicle2);
            const results = await Promise.all([acceptTripLoading(pool, a), acceptTripLoading(pool, a), acceptTripLoading(pool, b)]);
            assert.equal(results.filter(r => r.ok).length, 1);
            assert.ok(results.some(r => r.code === "TRIP_INVALID_STATUS"));
            assert.equal((await pool.query("SELECT count(*)::int AS count FROM trips WHERE status='LOADING'")).rows[0].count, 1);
            const starts = await Promise.all([startTripLoading(pool, a), startTripLoading(pool, a)]);
            assert.equal(starts.filter(r => r.ok).length, 1);
            assert.equal(starts.find(r => !r.ok).code, "TRIP_LOADING_ALREADY_STARTED");
            const finishes = await Promise.all([finish(a, 6), finish(a, 8)]);
            assert.equal(finishes.filter(r => r.ok).length, 1);
            assert.equal(finishes.find(r => !r.ok).code, "TRIP_INVALID_STATUS");
            assert.equal((await acceptTripLoading(pool, b)).ok, true);
        });
        await pool.query("DELETE FROM trips");
        await t.test("РБУ: начало ждёт регистрацию паузы или поломки и проверяет сохранённое состояние", async () => {
            for (const condition of ["pause", "breakdown"]) {
                const p = await pour(); const a = await queued(p);
                assert.equal((await acceptTripLoading(pool, a)).ok, true);
                const blocker = await pool.connect(); let pending;
                try {
                    await blocker.query("BEGIN");
                    if (condition === "pause") {
                        await blocker.query("UPDATE pour_jobs SET status='PAUSED', hold_reason='test' WHERE id=$1", [p]);
                    } else {
                        await blocker.query("UPDATE vehicles SET vehicle_status='maintenance' WHERE id=$1", [vehicle]);
                    }
                    pending = startTripLoading(pool, a);
                    await waitForLocks();
                    await blocker.query("COMMIT");
                    assert.deepEqual(await pending, { ok: false, code: condition === "pause" ? "POUR_JOB_INVALID_STATUS" : "VEHICLE_NOT_OPERATIONAL" });
                    assert.equal((await savedTrip(a)).actual_loading_start_at, null);
                    assert.equal((await pool.query("SELECT started_at FROM pour_jobs WHERE id=$1", [p])).rows[0].started_at, null);
                } finally {
                    await blocker.query("ROLLBACK"); blocker.release();
                    if (pending) await pending;
                }
                await pool.query("DELETE FROM trips");
                await pool.query("UPDATE vehicles SET vehicle_status='operational' WHERE id=$1", [vehicle]);
            }
        });
        await t.test("РБУ: включение более раннего рейса в очередь видно после ожидания блокировки поста", async () => {
            const early = await make(await pour()); const late = await queued(await pour(), vehicle2);
            const blocker = await pool.connect(); let assignment; let acceptance;
            try {
                await blocker.query("BEGIN");
                await blocker.query("SELECT pg_advisory_xact_lock(72401, 1)");
                assignment = assignVehicleToTrip(pool, early.trip.trip_id);
                await waitForLocks();
                acceptance = acceptTripLoading(pool, late);
                await waitForLocks(2);
                await blocker.query("COMMIT");
                assert.equal((await assignment).ok, true);
                assert.deepEqual(await acceptance, { ok: false, code: "TRIP_NOT_FIRST_IN_QUEUE" });
            } finally {
                await blocker.query("ROLLBACK"); blocker.release();
                await Promise.all([assignment, acceptance].filter(Boolean));
            }
        });
        await pool.query("DELETE FROM trips");
        await t.test("РБУ: ошибка записи начала заливки откатывает отметку рейса; ошибка завершения сохраняет пост", async () => {
            const p = await pour(); const a = await queued(p);
            await acceptTripLoading(pool, a);
            await pool.query(`CREATE FUNCTION reject_loading_test() RETURNS trigger LANGUAGE plpgsql AS
                $$ BEGIN RAISE EXCEPTION 'test loading failure'; END $$`);
            await pool.query("CREATE TRIGGER reject_loading_test BEFORE UPDATE ON pour_jobs FOR EACH ROW EXECUTE FUNCTION reject_loading_test()");
            try {
                await assert.rejects(() => startTripLoading(pool, a), e => e.code === "P0001");
                assert.equal((await savedTrip(a)).actual_loading_start_at, null);
                assert.equal((await pool.query("SELECT status FROM pour_jobs WHERE id=$1", [p])).rows[0].status, "PLANNED");
            } finally { await pool.query("DROP TRIGGER reject_loading_test ON pour_jobs"); }
            await startTripLoading(pool, a);
            await pool.query("CREATE TRIGGER reject_loading_test BEFORE UPDATE ON trips FOR EACH ROW EXECUTE FUNCTION reject_loading_test()");
            try {
                await assert.rejects(() => finish(a, 6), e => e.code === "P0001");
                const saved = await savedTrip(a);
                assert.equal(saved.status, "LOADING"); assert.equal(saved.loaded_volume_m3, null); assert.equal(saved.actual_departure_at, null);
            } finally {
                await pool.query("DROP TRIGGER reject_loading_test ON trips");
                await pool.query("DROP FUNCTION reject_loading_test()");
            }
            assert.equal((await finish(a, 6)).ok, true);
        });
    } finally {
        await pool.end();
        if (schemaCreated) await admin.query(`DROP SCHEMA ${schema} CASCADE`);
        await admin.end();
    }
});
