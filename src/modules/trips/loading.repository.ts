import type { PoolClient } from "pg";
import {
    optionalRow,
    requiredRow,
    QueryResultError,
} from "../../db/query-result.js";
import { acquireLoadingQueueLock as acquireLoadingQueueLockQuery } from "./sql/acquire-loading-queue-lock.queries.js";
import {
    selectTripForLoading,
    selectLoadingVehicle as selectLoadingVehicleQuery,
    selectLoadingQueue as selectLoadingQueueQuery,
    acceptTripForLoading,
    startTripLoading,
    startPourJobLoading,
    finishTripLoading,
} from "./sql/loading.queries.js";

export async function lockTripForLoading(client: PoolClient, tripId: string) {
    const trip = optionalRow(
        await selectTripForLoading.run(
            {
                tripId,
            },
            client,
        ),
        "SelectTripForLoading",
    );
    if (trip === undefined) return undefined;

    if (
        typeof trip.id !== "string" ||
        typeof trip.status !== "string" ||
        (trip.vehicle_id !== null && typeof trip.vehicle_id !== "string") ||
        ![2, 4, 6, 8].includes(trip.planned_volume_m3 ?? 0) ||
        !(trip.planned_loading_start_at instanceof Date) ||
        !Number.isFinite(trip.planned_loading_start_at.getTime()) ||
        (trip.actual_loading_start_at !== null &&
            (!(trip.actual_loading_start_at instanceof Date) ||
                !Number.isFinite(trip.actual_loading_start_at.getTime())))
    ) {
        throw new QueryResultError("SelectTripForLoading");
    }
    return trip;
}

export async function lockLoadingVehicle(
    client: PoolClient,
    vehicleId: string,
) {
    const vehicle = requiredRow(
        await selectLoadingVehicleQuery.run(
            {
                vehicleId,
            },
            client,
        ),
        "SelectLoadingVehicle",
    );
    if (
        vehicle.id !== vehicleId ||
        typeof vehicle.vehicle_status !== "string"
    ) {
        throw new QueryResultError("SelectLoadingVehicle");
    }
    return vehicle;
}

export async function acquireLoadingQueueLock(client: PoolClient) {
    requiredRow(
        await acquireLoadingQueueLockQuery.run(undefined, client),
        "AcquireLoadingQueueLock",
    );
}

export async function selectLoadingQueue(client: PoolClient) {
    const queue = requiredRow(
        await selectLoadingQueueQuery.run(undefined, client),
        "SelectLoadingQueue",
    );
    if (
        typeof queue.post_busy !== "boolean" ||
        (queue.first_trip_id !== null &&
            typeof queue.first_trip_id !== "string")
    ) {
        throw new QueryResultError("SelectLoadingQueue");
    }
    return queue;
}

export async function acceptLoading(client: PoolClient, tripId: string) {
    const saved = requiredRow(
        await acceptTripForLoading.run(
            {
                tripId,
            },
            client,
        ),
        "AcceptTripForLoading",
    );
    if (saved.id !== tripId) throw new QueryResultError("AcceptTripForLoading");
}

export async function startLoading(
    client: PoolClient,
    tripId: string,
    startedAt: string,
) {
    const saved = requiredRow(
        await startTripLoading.run(
            {
                tripId,
                startedAt,
            },
            client,
        ),
        "StartTripLoading",
    );
    if (
        !(saved.actual_loading_start_at instanceof Date) ||
        saved.actual_loading_start_at.toISOString() !== startedAt
    ) {
        throw new QueryResultError("StartTripLoading");
    }
    return saved.actual_loading_start_at;
}

export async function startPourLoading(
    client: PoolClient,
    pourJobId: string,
    startedAt: string,
) {
    const saved = requiredRow(
        await startPourJobLoading.run(
            {
                pourJobId,
                startedAt,
            },
            client,
        ),
        "StartPourJobLoading",
    );
    if (saved.id !== pourJobId)
        throw new QueryResultError("StartPourJobLoading");
}

export async function finishLoading(
    client: PoolClient,
    tripId: string,
    loadedVolumeM3: number,
    departedAt: string,
) {
    const saved = requiredRow(
        await finishTripLoading.run(
            {
                tripId,
                loadedVolumeM3,
                departedAt,
            },
            client,
        ),
        "FinishTripLoading",
    );
    if (
        saved.loaded_volume_m3 !== loadedVolumeM3 ||
        !(saved.actual_departure_at instanceof Date) ||
        saved.actual_departure_at.toISOString() !== departedAt
    ) {
        throw new QueryResultError("FinishTripLoading");
    }
    return {
        loaded_volume_m3: loadedVolumeM3,
        actual_departure_at: departedAt,
    };
}
