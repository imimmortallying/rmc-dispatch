import type { PoolClient } from "pg";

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
    vehicle_id: string | null;
    status: string;
    planned_volume_m3: string;
}
// vehicleId/tripId сослать на существующий тип
export async function selectTripById(client: PoolClient, tripId: string) {
    const sql = `SELECT id, vehicle_id, planned_volume_m3, status FROM trips where id = $1 FOR UPDATE`;
    return client.query<TripRow>(sql, [tripId]);
}
