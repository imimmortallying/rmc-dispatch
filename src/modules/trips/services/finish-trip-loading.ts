import type { Pool } from "pg";
import { rollback, RollbackError } from "../../../db/rollback.js";
import { selectLoadingContext, lockLoadingPost, finishLoading } from "../loading.repository.js";
import { LoadingOutcomeUnknownError, type LoadingFailureCode } from "../loading.errors.js";
import type { FinishLoadingRequest, FinishLoadingResponse } from "../loading.schemas.js";

type FinishTripLoadingResult =
    | {
          ok: true;
          trip: FinishLoadingResponse;
      }
    | {
          ok: false;
          code: LoadingFailureCode;
      };

export async function finishTripLoading(
    pool: Pool,
    input: FinishLoadingRequest,
): Promise<FinishTripLoadingResult> {
    const client = await pool.connect();
    let destroyClient = false;
    let isCommitStarted = false;
    try {
        await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
        const context = await selectLoadingContext(client, input.trip_id);
        if (context === undefined) {
            await rollback(client);
            return {
                ok: false,
                code: "NO_TRIP_FOUND",
            };
        }
        const { trip } = context;
        if (trip.status !== "LOADING") {
            await rollback(client);
            return {
                ok: false,
                code: "TRIP_INVALID_STATUS",
            };
        }
        if (trip.actual_loading_start_at === null) {
            await rollback(client);
            return {
                ok: false,
                code: "TRIP_LOADING_NOT_STARTED",
            };
        }
        if (trip.vehicle_id === null) {
            await rollback(client);
            return {
                ok: false,
                code: "TRIP_HAS_NO_VEHICLE",
            };
        }
        if (input.loaded_volume_m3 > (trip.planned_volume_m3 ?? 0)) {
            await rollback(client);
            return {
                ok: false,
                code: "LOADED_VOLUME_EXCEEDS_PLANNED",
            };
        }
        await lockLoadingPost(client);
        const saved = await finishLoading(
            client, input.trip_id, input.loaded_volume_m3, new Date().toISOString(),
        );
        const result: FinishLoadingResponse = {
            trip_id: input.trip_id,
            vehicle_id: trip.vehicle_id,
            status: "IN_TRANSIT_TO_SITE",
            ...saved,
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
            throw new LoadingOutcomeUnknownError("FINISH", error);
        }
        if (error instanceof RollbackError) {
            destroyClient = true;
            throw error;
        }
        try {
            await rollback(client);
        } catch (rollbackError) {
            destroyClient = true;
            throw new AggregateError([error, rollbackError], "Ошибка завершения обслуживания и отката");
        }
        throw error;
    } finally {
        client.release(destroyClient);
    }
}
