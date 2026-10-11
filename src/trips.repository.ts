import type { PoolClient } from "pg";

export async function selectAvailableVehicle(client: PoolClient) {
    const sql = `
   SELECT v.id
   FROM vehicles v
   WHERE v.vehicle_status = 'operational'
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
    return client.query(sql);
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
    return client.query(sql, [vehicleId]);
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

// vehicleId/tripId сослать на существующий тип
export async function selectTripById(client: PoolClient, tripId: string) {
    const sql = `SELECT id, vehicle_id FROM trips where id = $1 AND status = 'PLANNED' FOR UPDATE`;
    return client.query(sql, [tripId]);
}
