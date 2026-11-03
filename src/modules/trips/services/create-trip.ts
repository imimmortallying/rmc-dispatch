import type { Pool } from "pg";
import { rollback, RollbackError } from "../../../db/rollback.js";
import { isValidDate } from "../../../shared/date-time.js";
import {
    selectPourJobById,
    selectRemainingVolume,
    insertTrip,
} from "../trips.repository.js";
import {
    CreateTripOutcomeUnknownError,
    type CreateTripFailureCode,
} from "../trips.errors.js";
import type { CreateTripRequest, CreateTripResponse } from "../trips.schemas.js";

type CreateTripResult =
    | {
          ok: true;
          trip: CreateTripResponse;
      }
    | {
          ok: false;
          code: Exclude<CreateTripFailureCode, "POUR_JOB_VOLUME_EXCEEDED">;
      }
    | {
          ok: false;
          code: "POUR_JOB_VOLUME_EXCEEDED";
          remainingVolumeM3: string;
      };

/**
 * Создание запланированного рейса без автомобиля.
 * [TX-04: требования и порядок проверок](../../../../docs/06_TRANSACTION_SCENARIOS.md#tx04-create-trip-requirements).
 */
export const createTrip = async (
    pool: Pool,
    input: CreateTripRequest,
): Promise<CreateTripResult> => {
    const plannedLoadingStartAt = new Date(input.planned_loading_start_at);
    const plannedSiteArrivalAt = new Date(input.planned_site_arrival_at);

    if (
        !isValidDate(plannedLoadingStartAt) ||
        !isValidDate(plannedSiteArrivalAt) ||
        plannedSiteArrivalAt <= plannedLoadingStartAt
    ) {
        return {
            ok: false,
            code: "TRIP_INVALID_SCHEDULE",
        };
    }

    const plannedLoadingStartAtIso = plannedLoadingStartAt.toISOString();
    const plannedSiteArrivalAtIso = plannedSiteArrivalAt.toISOString();

    const client = await pool.connect();
    let destroyClient = false;
    let isCommitStarted = false;

    try {
        await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
        const pourJob = await selectPourJobById(client, input.pour_job_id);

        if (pourJob === undefined) {
            await rollback(client);
            return {
                ok: false,
                code: "NO_POUR_JOB_FOUND",
            };
        }

        if (!["PLANNED", "IN_PROGRESS", "PAUSED"].includes(pourJob.status)) {
            await rollback(client);
            return {
                ok: false,
                code: "POUR_JOB_INVALID_STATUS",
            };
        }

        const allocation = await selectRemainingVolume(
            client,
            input.pour_job_id,
            input.planned_volume_m3,
        );

        if (!allocation.fits) {
            await rollback(client);
            return {
                ok: false,
                code: "POUR_JOB_VOLUME_EXCEEDED",
                remainingVolumeM3: allocation.remaining_volume_m3,
            };
        }

        // Один вызов создаёт один элемент плана; назначение машины — отдельная операция.
        const created = await insertTrip(client, {
            ...input,
            planned_loading_start_at: plannedLoadingStartAtIso,
            planned_site_arrival_at: plannedSiteArrivalAtIso,
        });

        const trip: CreateTripResponse = {
            trip_id: created.id,
            pour_job_id: created.pour_job_id,
            status: created.status,
            vehicle_id: created.vehicle_id,
            planned_volume_m3: created.planned_volume_m3,
            planned_loading_start_at:
                created.planned_loading_start_at.toISOString(),
            planned_site_arrival_at:
                created.planned_site_arrival_at.toISOString(),
        };
        isCommitStarted = true;
        await client.query("COMMIT");
        return {
            ok: true,
            trip,
        };
    } catch (error) {
        if (isCommitStarted) {
            destroyClient = true;
            throw new CreateTripOutcomeUnknownError(error);
        }

        if (error instanceof RollbackError) {
            destroyClient = true;
            throw error;
        }

        try {
            await rollback(client);
        } catch (rollbackError) {
            destroyClient = true;
            throw new AggregateError(
                [error, rollbackError],
                "Ошибка создания рейса и последующего отката",
            );
        }
        throw error;
    } finally {
        client.release(destroyClient);
    }
};
