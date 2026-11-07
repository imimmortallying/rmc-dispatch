import type { Pool } from "pg";
import { QueryResultError } from "../../../db/query-result.js";
import { rollback, RollbackError } from "../../../db/rollback.js";
import { lockPourJobForTrip } from "../trips.repository.js";
import {
    lockTripForLoading, lockLoadingVehicle, acquireLoadingQueueLock,
    startLoading, startPourLoading,
} from "../loading.repository.js";
import { LoadingOutcomeUnknownError, type LoadingFailureCode } from "../loading.errors.js";
import type { StartLoadingResponse } from "../loading.schemas.js";

type StartTripLoadingResult =
    | {
          ok: true;
          trip: StartLoadingResponse;
      }
    | {
          ok: false;
          code: LoadingFailureCode;
      };

export async function startTripLoading(pool: Pool, tripId: string): Promise<StartTripLoadingResult> {
    const client = await pool.connect();
    let destroyClient = false;
    let isCommitStarted = false;
    try {
        await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
        const pourJob = await lockPourJobForTrip(client, tripId);
        const trip = await lockTripForLoading(client, tripId);
        if (trip === undefined) {
            await rollback(client);
            return {
                ok: false,
                code: "NO_TRIP_FOUND",
            };
        }
        if (pourJob === undefined || pourJob.id !== trip.pour_job_id) {
            throw new QueryResultError("SelectTripForLoading");
        }
        if (trip.status !== "LOADING") {
            await rollback(client);
            return {
                ok: false,
                code: "TRIP_INVALID_STATUS",
            };
        }
        if (trip.actual_loading_start_at !== null) {
            await rollback(client);
            return {
                ok: false,
                code: "TRIP_LOADING_ALREADY_STARTED",
            };
        }
        if (trip.vehicle_id === null) {
            await rollback(client);
            return {
                ok: false,
                code: "TRIP_HAS_NO_VEHICLE",
            };
        }
        const vehicle = await lockLoadingVehicle(client, trip.vehicle_id);
        if (vehicle.vehicle_status !== "operational") {
            await rollback(client);
            return {
                ok: false,
                code: "VEHICLE_NOT_OPERATIONAL",
            };
        }
        if (pourJob.status !== "PLANNED" && pourJob.status !== "IN_PROGRESS") {
            await rollback(client);
            return {
                ok: false,
                code: "POUR_JOB_INVALID_STATUS",
            };
        }
        await acquireLoadingQueueLock(client);
        const startedAt = new Date().toISOString();
        const savedStart = await startLoading(client, tripId, startedAt);
        if (pourJob.status === "PLANNED") {
            await startPourLoading(client, pourJob.id, startedAt);
        }
        const result: StartLoadingResponse = {
            trip_id: tripId,
            vehicle_id: trip.vehicle_id,
            status: "LOADING",
            actual_loading_start_at: savedStart.toISOString(),
        };
        isCommitStarted = true;
        await client.query("COMMIT");
        return {
            ok: true,
            trip: result,
        };
    } catch (error) {
        if (isCommitStarted) {
            destroyClient = true;
            throw new LoadingOutcomeUnknownError("START", error);
        }
        if (error instanceof RollbackError) {
            destroyClient = true;
            throw error;
        }
        try {
            await rollback(client);
        } catch (rollbackError) {
            destroyClient = true;
            throw new AggregateError([error, rollbackError], "Ошибка начала замеса и отката");
        }
        throw error;
    } finally {
        client.release(destroyClient);
    }
}
