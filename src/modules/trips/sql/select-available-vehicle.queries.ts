/** Types generated for queries found in "src/modules/trips/sql/select-available-vehicle.sql" */
import { PreparedQuery } from '@pgtyped/runtime';

export type NumberOrString = number | string;

/** 'SelectAvailableVehicle' parameters type */
export interface ISelectAvailableVehicleParams {
  plannedVolumeM3: NumberOrString;
}

/** 'SelectAvailableVehicle' return type */
export interface ISelectAvailableVehicleResult {
  id: string;
}

/** 'SelectAvailableVehicle' query type */
export interface ISelectAvailableVehicleQuery {
  params: ISelectAvailableVehicleParams;
  result: ISelectAvailableVehicleResult;
}

const selectAvailableVehicleIR: any = {"usedParamSet":{"plannedVolumeM3":true},"params":[{"name":"plannedVolumeM3","required":true,"transform":{"type":"scalar"},"locs":[{"a":96,"b":112}]}],"statement":"SELECT v.id\nFROM vehicles v\nWHERE\n    v.vehicle_status = 'operational'\n    AND v.capacity_m3 >= :plannedVolumeM3!\n    AND NOT EXISTS (\n        SELECT t.id\n        FROM trips t\n        WHERE\n            t.vehicle_id = v.id\n            AND t.status IN (\n                'PLANNED', 'LOADING', 'IN_TRANSIT_TO_SITE',\n                'ARRIVED_AT_SITE', 'UNLOADING', 'RETURNING'\n            )\n    )\nORDER BY v.id\nLIMIT 1\nFOR UPDATE SKIP LOCKED"};

/**
 * Query generated from SQL:
 * ```
 * SELECT v.id
 * FROM vehicles v
 * WHERE
 *     v.vehicle_status = 'operational'
 *     AND v.capacity_m3 >= :plannedVolumeM3!
 *     AND NOT EXISTS (
 *         SELECT t.id
 *         FROM trips t
 *         WHERE
 *             t.vehicle_id = v.id
 *             AND t.status IN (
 *                 'PLANNED', 'LOADING', 'IN_TRANSIT_TO_SITE',
 *                 'ARRIVED_AT_SITE', 'UNLOADING', 'RETURNING'
 *             )
 *     )
 * ORDER BY v.id
 * LIMIT 1
 * FOR UPDATE SKIP LOCKED
 * ```
 */
export const selectAvailableVehicle = new PreparedQuery<ISelectAvailableVehicleParams,ISelectAvailableVehicleResult>(selectAvailableVehicleIR);


