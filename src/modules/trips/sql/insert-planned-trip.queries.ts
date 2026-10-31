/** Types generated for queries found in "src/modules/trips/sql/insert-planned-trip.sql" */
import { PreparedQuery } from '@pgtyped/runtime';

export type DateOrString = Date | string;

export type NumberOrString = number | string;

/** 'InsertPlannedTrip' parameters type */
export interface IInsertPlannedTripParams {
  plannedLoadingStartAt: DateOrString;
  plannedSiteArrivalAt: DateOrString;
  plannedVolumeM3: NumberOrString;
  pourJobId: NumberOrString;
}

/** 'InsertPlannedTrip' return type */
export interface IInsertPlannedTripResult {
  id: string;
  planned_loading_start_at: Date;
  planned_site_arrival_at: Date;
  planned_volume_m3: number | null;
  pour_job_id: string;
  status: string;
  vehicle_id: string | null;
}

/** 'InsertPlannedTrip' query type */
export interface IInsertPlannedTripQuery {
  params: IInsertPlannedTripParams;
  result: IInsertPlannedTripResult;
}

const insertPlannedTripIR: any = {"usedParamSet":{"pourJobId":true,"plannedVolumeM3":true,"plannedLoadingStartAt":true,"plannedSiteArrivalAt":true},"params":[{"name":"pourJobId","required":true,"transform":{"type":"scalar"},"locs":[{"a":161,"b":171}]},{"name":"plannedVolumeM3","required":true,"transform":{"type":"scalar"},"locs":[{"a":178,"b":194}]},{"name":"plannedLoadingStartAt","required":true,"transform":{"type":"scalar"},"locs":[{"a":201,"b":223}]},{"name":"plannedSiteArrivalAt","required":true,"transform":{"type":"scalar"},"locs":[{"a":230,"b":251}]}],"statement":"INSERT INTO trips (\n    pour_job_id,\n    planned_volume_m3,\n    planned_loading_start_at,\n    planned_site_arrival_at,\n    status,\n    vehicle_id\n)\nVALUES (\n    :pourJobId!,\n    :plannedVolumeM3!,\n    :plannedLoadingStartAt!,\n    :plannedSiteArrivalAt!,\n    'PLANNED',\n    null\n)\nRETURNING\n    id,\n    pour_job_id,\n    status,\n    vehicle_id,\n    planned_volume_m3::integer AS planned_volume_m3,\n    planned_loading_start_at,\n    planned_site_arrival_at"};

/**
 * Query generated from SQL:
 * ```
 * INSERT INTO trips (
 *     pour_job_id,
 *     planned_volume_m3,
 *     planned_loading_start_at,
 *     planned_site_arrival_at,
 *     status,
 *     vehicle_id
 * )
 * VALUES (
 *     :pourJobId!,
 *     :plannedVolumeM3!,
 *     :plannedLoadingStartAt!,
 *     :plannedSiteArrivalAt!,
 *     'PLANNED',
 *     null
 * )
 * RETURNING
 *     id,
 *     pour_job_id,
 *     status,
 *     vehicle_id,
 *     planned_volume_m3::integer AS planned_volume_m3,
 *     planned_loading_start_at,
 *     planned_site_arrival_at
 * ```
 */
export const insertPlannedTrip = new PreparedQuery<IInsertPlannedTripParams,IInsertPlannedTripResult>(insertPlannedTripIR);


