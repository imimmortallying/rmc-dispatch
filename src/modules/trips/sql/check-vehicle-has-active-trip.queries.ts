/** Types generated for queries found in "src/modules/trips/sql/check-vehicle-has-active-trip.sql" */
import { PreparedQuery } from '@pgtyped/runtime';

export type NumberOrString = number | string;

/** 'CheckVehicleHasActiveTrip' parameters type */
export interface ICheckVehicleHasActiveTripParams {
  vehicleId: NumberOrString;
}

/** 'CheckVehicleHasActiveTrip' return type */
export interface ICheckVehicleHasActiveTripResult {
  is_assigned: boolean;
}

/** 'CheckVehicleHasActiveTrip' query type */
export interface ICheckVehicleHasActiveTripQuery {
  params: ICheckVehicleHasActiveTripParams;
  result: ICheckVehicleHasActiveTripResult;
}

const checkVehicleHasActiveTripIR: any = {"usedParamSet":{"vehicleId":true},"params":[{"name":"vehicleId","required":true,"transform":{"type":"scalar"},"locs":[{"a":146,"b":156}]}],"statement":"SELECT EXISTS( -- EXISTS не возвращает NULL; ! в псевдониме уточняет тип для PgTyped.\n    SELECT id\n    FROM trips\n    WHERE\n        vehicle_id = :vehicleId!\n        AND status IN (\n            'PLANNED', 'LOADING', 'IN_TRANSIT_TO_SITE',\n            'ARRIVED_AT_SITE', 'UNLOADING', 'RETURNING'\n        )\n) AS \"is_assigned!\""};

/**
 * Query generated from SQL:
 * ```
 * SELECT EXISTS( -- EXISTS не возвращает NULL; ! в псевдониме уточняет тип для PgTyped.
 *     SELECT id
 *     FROM trips
 *     WHERE
 *         vehicle_id = :vehicleId!
 *         AND status IN (
 *             'PLANNED', 'LOADING', 'IN_TRANSIT_TO_SITE',
 *             'ARRIVED_AT_SITE', 'UNLOADING', 'RETURNING'
 *         )
 * ) AS "is_assigned!"
 * ```
 */
export const checkVehicleHasActiveTrip = new PreparedQuery<ICheckVehicleHasActiveTripParams,ICheckVehicleHasActiveTripResult>(checkVehicleHasActiveTripIR);


