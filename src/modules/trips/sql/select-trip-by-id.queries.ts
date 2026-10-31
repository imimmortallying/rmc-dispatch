/** Types generated for queries found in "src/modules/trips/sql/select-trip-by-id.sql" */
import { PreparedQuery } from '@pgtyped/runtime';

export type NumberOrString = number | string;

/** 'SelectTripById' parameters type */
export interface ISelectTripByIdParams {
  tripId: NumberOrString;
}

/** 'SelectTripById' return type */
export interface ISelectTripByIdResult {
  id: string;
  planned_volume_m3: string;
  pour_job_id: string;
  status: string;
  vehicle_id: string | null;
}

/** 'SelectTripById' query type */
export interface ISelectTripByIdQuery {
  params: ISelectTripByIdParams;
  result: ISelectTripByIdResult;
}

const selectTripByIdIR: any = {"usedParamSet":{"tripId":true},"params":[{"name":"tripId","required":true,"transform":{"type":"scalar"},"locs":[{"a":104,"b":111}]}],"statement":"SELECT\n    id,\n    pour_job_id,\n    vehicle_id,\n    planned_volume_m3,\n    status\nFROM trips\nWHERE id = :tripId!\nFOR UPDATE"};

/**
 * Query generated from SQL:
 * ```
 * SELECT
 *     id,
 *     pour_job_id,
 *     vehicle_id,
 *     planned_volume_m3,
 *     status
 * FROM trips
 * WHERE id = :tripId!
 * FOR UPDATE
 * ```
 */
export const selectTripById = new PreparedQuery<ISelectTripByIdParams,ISelectTripByIdResult>(selectTripByIdIR);


