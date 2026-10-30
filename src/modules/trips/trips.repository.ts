import type { PoolClient } from "pg";
import type { CreateTripRequest } from "./trips.schemas.js";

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

// когда создается рейс, нужно проверить, нужно ли вообще что-то доставлять
// в рамках этой заливки
// для этого нужно учесть, сколько бетона уже в пути, сколько уже уложено
// это рассчитывается из суммы объемов поездок, учитывая их статусы

// что за fits? проверка, чтобы то, что осталось доставить в рамках заливки
// было больше, чем то, что мы собираемся загрузить в рейс?

// а разве мы не должны сначала посчитать, есть ли остаток и какой он. Затем уже, учитывая остаток, наполнять рейс?
// а то мы при создании рейса передаем число в input, но откуда диспетчер взял это число? Из головы?

// значит, это число где-то считается отдельно? Может, в ui диспетчера ему предлагаются актуальные числа
// а при создании мы уже используем готовое число?

// Вызывать после блокировки заливки; арифметика NUMERIC остаётся в PostgreSQL.
// TODO: после утверждения бизнес-логики сделать явный контракт результата repository.
// Сейчас отсутствие заливки даёт rows = []; rows[0] в JavaScript будет undefined.
// Другая запись SQL может вернуть строку с NULL-полями вместо пустого массива.
// Тип client.query<R> задаётся вручную и не проверяет SQL; TypeScript не преобразует NULL в undefined.
// Сервис должен получать согласованные исходы, не зависящие от формы SQL и ответа драйвера.
// Задача и критерии: docs/03_LEARNING_AND_DESIGN_WORKPLAN.md, ближайшие шаги.
export function selectRemainingVolume(
    client: PoolClient,
    pourJobId: string,
    volume: number,
) {
    return client.query<{
        remaining_volume_m3: string;
        fits: boolean;
    }>(
        `
        SELECT
            remaining_volume_m3,
            remaining_volume_m3 >= $2::numeric AS fits
        FROM (
            SELECT
                p.total_volume_m3 - COALESCE((
                    SELECT
                        SUM(
                            CASE
                                WHEN t.status IN ('PLANNED', 'LOADING') THEN t.planned_volume_m3
                                ELSE t.loaded_volume_m3
                            END
                        )
                    FROM trips t
                    WHERE t.pour_job_id = p.id AND t.status NOT IN ('CANCELLED', 'FAILED')
                ), 0) AS remaining_volume_m3
            FROM pour_jobs p
            WHERE p.id = $1
        ) AS allocation`,
        [pourJobId, volume],
    );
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
