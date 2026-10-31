import type { PoolClient } from "pg";
import type { CreateTripRequest } from "./trips.schemas.js";
import { selectRemainingVolume as selectRemainingVolumeQuery } from "./sql/select-remaining-volume.queries.js";
import { RemainingVolumeResultError } from "./trips.errors.js";
import {
    optionalRow,
    requiredRow,
    QueryResultError,
} from "../../db/query-result.js";
import { selectAvailableVehicle as selectAvailableVehicleQuery } from "./sql/select-available-vehicle.queries.js";
import { checkVehicleHasActiveTrip as checkVehicleHasActiveTripQuery } from "./sql/check-vehicle-has-active-trip.queries.js";
import { assignVehicleToTrip as assignVehicleToTripQuery } from "./sql/assign-vehicle-to-trip.queries.js";
import { selectTripById as selectTripByIdQuery } from "./sql/select-trip-by-id.queries.js";
import { selectPourJobForAssignment as selectPourJobForAssignmentQuery } from "./sql/select-pour-job-for-assignment.queries.js";
import { selectPourJobById as selectPourJobByIdQuery } from "./sql/select-pour-job-by-id.queries.js";
import { insertPlannedTrip as insertPlannedTripQuery } from "./sql/insert-planned-trip.queries.js";

// при поиске подходящей машины нужно, в тот же момент проверок статуса, проверять, чтобы
// объем автомобиля был не меньше объема рейса, но и не больше max
export async function selectAvailableVehicle(
    client: PoolClient,
    planned_volume_m3: string,
) {
    const rows = await selectAvailableVehicleQuery.run(
        {
            plannedVolumeM3: planned_volume_m3,
        },
        client,
    );
    const vehicle = optionalRow(rows, "SelectAvailableVehicle");
    return vehicle;
}

export async function hasActiveTripForVehicle(
    client: PoolClient,
    vehicleId: string,
) {
    const rows = await checkVehicleHasActiveTripQuery.run(
        {
            vehicleId,
        },
        client,
    );
    const result = requiredRow(rows, "CheckVehicleHasActiveTrip");
    return result.is_assigned;
}

export async function assignVehicleQuery(
    client: PoolClient,
    vehicleId: string,
    tripId: string,
) {
    const rows = await assignVehicleToTripQuery.run(
        {
            vehicleId,
            tripId,
        },
        client,
    );
    requiredRow(rows, "AssignVehicleToTrip");
}
export async function selectTripById(client: PoolClient, tripId: string) {
    const rows = await selectTripByIdQuery.run(
        {
            tripId,
        },
        client,
    );
    const trip = optionalRow(rows, "SelectTripById");
    return trip;
}

export async function selectPourJobForAssignment(
    client: PoolClient,
    tripId: string,
) {
    const rows = await selectPourJobForAssignmentQuery.run(
        {
            tripId,
        },
        client,
    );
    const pourJob = optionalRow(rows, "SelectPourJobForAssignment");
    if (
        pourJob !== undefined &&
        (typeof pourJob.id !== "string" || typeof pourJob.status !== "string")
    ) {
        throw new QueryResultError("SelectPourJobForAssignment");
    }
    return pourJob;
}

export async function selectPourJobById(client: PoolClient, pourJobId: string) {
    const rows = await selectPourJobByIdQuery.run(
        {
            pourJobId,
        },
        client,
    );
    const pourJob = optionalRow(rows, "SelectPourJobById");
    if (
        pourJob !== undefined &&
        (typeof pourJob.id !== "string" || typeof pourJob.status !== "string")
    ) {
        throw new QueryResultError("SelectPourJobById");
    }
    return pourJob;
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
    const rows = await selectRemainingVolumeQuery.run(
        {
            pourJobId,
            volume,
        },
        client,
    );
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

export async function insertTrip(client: PoolClient, input: CreateTripRequest) {
    const rows = await insertPlannedTripQuery.run(
        {
            pourJobId: input.pour_job_id,
            plannedVolumeM3: input.planned_volume_m3,
            plannedLoadingStartAt: input.planned_loading_start_at,
            plannedSiteArrivalAt: input.planned_site_arrival_at,
        },
        client,
    );
    const created = requiredRow(rows, "InsertPlannedTrip");
    if (
        created.status !== "PLANNED" ||
        created.vehicle_id !== null ||
        created.planned_volume_m3 !== input.planned_volume_m3
    ) {
        throw new QueryResultError("InsertPlannedTrip");
    }
    return {
        id: created.id,
        pour_job_id: created.pour_job_id,
        status: created.status,
        vehicle_id: created.vehicle_id,
        planned_volume_m3: created.planned_volume_m3,
        planned_loading_start_at: created.planned_loading_start_at,
        planned_site_arrival_at: created.planned_site_arrival_at,
    } as const;
}
