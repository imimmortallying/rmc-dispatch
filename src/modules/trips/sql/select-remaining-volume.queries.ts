/** Types generated for queries found in "src/modules/trips/sql/select-remaining-volume.sql" */
import { PreparedQuery } from '@pgtyped/runtime';

export type NumberOrString = number | string;

/** 'SelectRemainingVolume' parameters type */
export interface ISelectRemainingVolumeParams {
  pourJobId: NumberOrString;
  volume: NumberOrString;
}

/** 'SelectRemainingVolume' return type */
export interface ISelectRemainingVolumeResult {
  fits: boolean | null;
  remaining_volume_m3: string | null;
}

/** 'SelectRemainingVolume' query type */
export interface ISelectRemainingVolumeQuery {
  params: ISelectRemainingVolumeParams;
  result: ISelectRemainingVolumeResult;
}

const selectRemainingVolumeIR: any = {"usedParamSet":{"volume":true,"pourJobId":true},"params":[{"name":"volume","required":true,"transform":{"type":"scalar"},"locs":[{"a":59,"b":66}]},{"name":"pourJobId","required":true,"transform":{"type":"scalar"},"locs":[{"a":643,"b":653}]}],"statement":"SELECT\n    remaining_volume_m3,\n    remaining_volume_m3 >= :volume!::numeric AS fits\nFROM (\n    SELECT\n        p.total_volume_m3 - COALESCE(\n            (\n                SELECT\n                    SUM(\n                        CASE\n                            WHEN t.status IN ('PLANNED', 'LOADING') THEN t.planned_volume_m3\n                            ELSE t.loaded_volume_m3\n                        END\n                    )\n                FROM trips t\n                WHERE t.pour_job_id = p.id AND t.status NOT IN ('CANCELLED', 'FAILED')\n            ),\n            0\n        ) AS remaining_volume_m3\n    FROM pour_jobs p\n    WHERE p.id = :pourJobId!\n) AS allocation"};

/**
 * Query generated from SQL:
 * ```
 * SELECT
 *     remaining_volume_m3,
 *     remaining_volume_m3 >= :volume!::numeric AS fits
 * FROM (
 *     SELECT
 *         p.total_volume_m3 - COALESCE(
 *             (
 *                 SELECT
 *                     SUM(
 *                         CASE
 *                             WHEN t.status IN ('PLANNED', 'LOADING') THEN t.planned_volume_m3
 *                             ELSE t.loaded_volume_m3
 *                         END
 *                     )
 *                 FROM trips t
 *                 WHERE t.pour_job_id = p.id AND t.status NOT IN ('CANCELLED', 'FAILED')
 *             ),
 *             0
 *         ) AS remaining_volume_m3
 *     FROM pour_jobs p
 *     WHERE p.id = :pourJobId!
 * ) AS allocation
 * ```
 */
export const selectRemainingVolume = new PreparedQuery<ISelectRemainingVolumeParams,ISelectRemainingVolumeResult>(selectRemainingVolumeIR);


