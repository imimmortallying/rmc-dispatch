import type { PoolClient } from "pg";
import type { CreateTripRequest } from "./trips.schemas.js";
import { remainingVolume } from "./sql/remaining-volume.queries.js";
import { RemainingVolumeResultError } from "./trips.errors.js";

interface VehicleRow {
    id: string;
}

// при поиске подходящей машины нужно, в тот же момент проверок статуса, проверять, чтобы
// объем автомобиля был не меньше объема рейса, но и не больше max
export async function selectAvailableVehicle(
    client: PoolClient,
    planned_volume_m3: string,
) {
    const sql = `
   SELECT v.id
   FROM vehicles v
   WHERE v.vehicle_status = 'operational'
   AND v.capacity_m3 >= $1
     AND NOT EXISTS (
         SELECT t.id
         FROM trips t
         WHERE t.vehicle_id = v.id
           AND t.status IN (
               'PLANNED', 'LOADING', 'IN_TRANSIT_TO_SITE',
               'ARRIVED_AT_SITE', 'UNLOADING', 'RETURNING'
           )
     )
   ORDER BY v.id
   LIMIT 1
   FOR UPDATE SKIP LOCKED;
   `;
    return client.query<VehicleRow>(sql, [planned_volume_m3]);
}

// vehicleId сослать на существующий тип
export async function selectAssignedVehicle(
    client: PoolClient,
    vehicleId: string,
) {
    const sql = `
   SELECT id
   FROM trips
   WHERE vehicle_id = $1
     AND status IN (
         'PLANNED', 'LOADING', 'IN_TRANSIT_TO_SITE',
         'ARRIVED_AT_SITE', 'UNLOADING', 'RETURNING'
     );
     `;
    return client.query<Pick<TripRow, "id">>(sql, [vehicleId]);
}

// vehicleId/tripId сослать на существующий тип
export async function assignVehicleQuery(
    client: PoolClient,
    vehicleId: string,
    tripId: string,
) {
    const sql = `
   UPDATE trips
   SET vehicle_id = $1
   WHERE id = $2;
   `;
    return client.query(sql, [vehicleId, tripId]);
}
interface TripRow {
    id: string;
    pour_job_id: string;
    vehicle_id: string | null;
    status: string;
    planned_volume_m3: string;
}
// vehicleId/tripId сослать на существующий тип
export async function selectTripById(client: PoolClient, tripId: string) {
    const sql = `SELECT id, pour_job_id, vehicle_id, planned_volume_m3, status FROM trips where id = $1 FOR UPDATE`;
    return client.query<TripRow>(sql, [tripId]);
}

interface PourJobRow {
    id: string;
    status: string;
}

export function selectPourJobForAssignment(client: PoolClient, tripId: string) {
    return client.query<PourJobRow>(
        `
        SELECT id, status FROM pour_jobs
        WHERE id = (SELECT pour_job_id FROM trips WHERE id = $1)
        FOR UPDATE`,
        [tripId],
    );
}

export function selectPourJobById(client: PoolClient, pourJobId: string) {
    return client.query<PourJobRow>(
        "SELECT id, status FROM pour_jobs WHERE id = $1 FOR UPDATE",
        [pourJobId],
    );
}

// Вызывать после блокировки существующей заливки; арифметика NUMERIC остаётся в PostgreSQL.
// Контракт: один объект с объёмом и fits. Отсутствие строки, лишние строки и NULL
// в обязательных полях — техническая ошибка, а не «остатка нет» или «заливка не найдена».
// PgTyped генерирует тип строки; эта проверка подтверждает контракт при выполнении.
export async function selectRemainingVolume(
    client: PoolClient,
    pourJobId: string,
    volume: number,
) {
    const rows = await remainingVolume.run({
        pourJobId,
        volume,
    }, client);
    const allocation = rows[0];

    if (
        rows.length !== 1 ||
        allocation === undefined ||
        typeof allocation.remaining_volume_m3 !== "string" ||
        typeof allocation.fits !== "boolean"
    ) {
        throw new RemainingVolumeResultError();
    }

    return {
        remaining_volume_m3: allocation.remaining_volume_m3,
        fits: allocation.fits,
    };
}

interface CreatedTripRow {
    id: string;
    pour_job_id: string;
    status: "PLANNED";
    vehicle_id: null;
    planned_volume_m3: CreateTripRequest["planned_volume_m3"];
    planned_loading_start_at: Date;
    planned_site_arrival_at: Date;
}

export function insertTrip(client: PoolClient, input: CreateTripRequest) {
    return client.query<CreatedTripRow>(
        `
        INSERT INTO trips (
            pour_job_id,
            planned_volume_m3,
            planned_loading_start_at,
            planned_site_arrival_at,
            status,
            vehicle_id
        )
        VALUES ($1, $2, $3, $4, 'PLANNED', null)
        RETURNING
            id,
            pour_job_id,
            status,
            vehicle_id,
            planned_volume_m3::integer AS planned_volume_m3,
            planned_loading_start_at,
            planned_site_arrival_at`,
        [
            input.pour_job_id,
            input.planned_volume_m3,
            input.planned_loading_start_at,
            input.planned_site_arrival_at,
        ],
    );
}
