/** Types generated for queries found in "src/modules/trips/sql/loading.sql" */
import { PreparedQuery } from '@pgtyped/runtime';

export type DateOrString = Date | string;

export type NumberOrString = number | string;

/** 'SelectTripForLoading' parameters type */
export interface ISelectTripForLoadingParams {
  tripId: NumberOrString;
}

/** 'SelectTripForLoading' return type */
export interface ISelectTripForLoadingResult {
  actual_loading_start_at: Date | null;
  id: string;
  planned_loading_start_at: Date;
  planned_volume_m3: number | null;
  pour_job_id: string;
  status: string;
  vehicle_id: string | null;
}

/** 'SelectTripForLoading' query type */
export interface ISelectTripForLoadingQuery {
  params: ISelectTripForLoadingParams;
  result: ISelectTripForLoadingResult;
}

const selectTripForLoadingIR: any = {"usedParamSet":{"tripId":true},"params":[{"name":"tripId","required":true,"transform":{"type":"scalar"},"locs":[{"a":189,"b":196}]}],"statement":"SELECT\n    id,\n    pour_job_id,\n    vehicle_id,\n    status,\n    planned_volume_m3::int AS planned_volume_m3,\n    planned_loading_start_at,\n    actual_loading_start_at\nFROM trips\nWHERE id = :tripId!\nFOR UPDATE"};

/**
 * Query generated from SQL:
 * ```
 * SELECT
 *     id,
 *     pour_job_id,
 *     vehicle_id,
 *     status,
 *     planned_volume_m3::int AS planned_volume_m3,
 *     planned_loading_start_at,
 *     actual_loading_start_at
 * FROM trips
 * WHERE id = :tripId!
 * FOR UPDATE
 * ```
 */
export const selectTripForLoading = new PreparedQuery<ISelectTripForLoadingParams,ISelectTripForLoadingResult>(selectTripForLoadingIR);


/** 'SelectLoadingVehicle' parameters type */
export interface ISelectLoadingVehicleParams {
  vehicleId: NumberOrString;
}

/** 'SelectLoadingVehicle' return type */
export interface ISelectLoadingVehicleResult {
  id: string;
  vehicle_status: string;
}

/** 'SelectLoadingVehicle' query type */
export interface ISelectLoadingVehicleQuery {
  params: ISelectLoadingVehicleParams;
  result: ISelectLoadingVehicleResult;
}

const selectLoadingVehicleIR: any = {"usedParamSet":{"vehicleId":true},"params":[{"name":"vehicleId","required":true,"transform":{"type":"scalar"},"locs":[{"a":59,"b":69}]}],"statement":"SELECT\n    id,\n    vehicle_status\nFROM vehicles\nWHERE id = :vehicleId!\nFOR UPDATE"};

/**
 * Query generated from SQL:
 * ```
 * SELECT
 *     id,
 *     vehicle_status
 * FROM vehicles
 * WHERE id = :vehicleId!
 * FOR UPDATE
 * ```
 */
export const selectLoadingVehicle = new PreparedQuery<ISelectLoadingVehicleParams,ISelectLoadingVehicleResult>(selectLoadingVehicleIR);


/** 'SelectLoadingQueue' parameters type */
export type ISelectLoadingQueueParams = void;

/** 'SelectLoadingQueue' return type */
export interface ISelectLoadingQueueResult {
  first_trip_id: string | null;
  post_busy: boolean | null;
}

/** 'SelectLoadingQueue' query type */
export interface ISelectLoadingQueueQuery {
  params: ISelectLoadingQueueParams;
  result: ISelectLoadingQueueResult;
}

const selectLoadingQueueIR: any = {"usedParamSet":{},"params":[],"statement":"SELECT\n    (\n        SELECT id FROM trips\n        WHERE status = 'PLANNED' AND vehicle_id IS NOT NULL\n        ORDER BY planned_loading_start_at, id\n        LIMIT 1\n    ) AS first_trip_id,\n    EXISTS(\n        SELECT 1 FROM trips\n        WHERE status = 'LOADING'\n    ) AS post_busy"};

/**
 * Query generated from SQL:
 * ```
 * SELECT
 *     (
 *         SELECT id FROM trips
 *         WHERE status = 'PLANNED' AND vehicle_id IS NOT NULL
 *         ORDER BY planned_loading_start_at, id
 *         LIMIT 1
 *     ) AS first_trip_id,
 *     EXISTS(
 *         SELECT 1 FROM trips
 *         WHERE status = 'LOADING'
 *     ) AS post_busy
 * ```
 */
export const selectLoadingQueue = new PreparedQuery<ISelectLoadingQueueParams,ISelectLoadingQueueResult>(selectLoadingQueueIR);


/** 'AcceptTripForLoading' parameters type */
export interface IAcceptTripForLoadingParams {
  tripId: NumberOrString;
}

/** 'AcceptTripForLoading' return type */
export interface IAcceptTripForLoadingResult {
  id: string;
}

/** 'AcceptTripForLoading' query type */
export interface IAcceptTripForLoadingQuery {
  params: IAcceptTripForLoadingParams;
  result: IAcceptTripForLoadingResult;
}

const acceptTripForLoadingIR: any = {"usedParamSet":{"tripId":true},"params":[{"name":"tripId","required":true,"transform":{"type":"scalar"},"locs":[{"a":47,"b":54}]}],"statement":"UPDATE trips\nSET status = 'LOADING'\nWHERE id = :tripId!\nRETURNING id"};

/**
 * Query generated from SQL:
 * ```
 * UPDATE trips
 * SET status = 'LOADING'
 * WHERE id = :tripId!
 * RETURNING id
 * ```
 */
export const acceptTripForLoading = new PreparedQuery<IAcceptTripForLoadingParams,IAcceptTripForLoadingResult>(acceptTripForLoadingIR);


/** 'StartTripLoading' parameters type */
export interface IStartTripLoadingParams {
  startedAt: DateOrString;
  tripId: NumberOrString;
}

/** 'StartTripLoading' return type */
export interface IStartTripLoadingResult {
  actual_loading_start_at: Date | null;
}

/** 'StartTripLoading' query type */
export interface IStartTripLoadingQuery {
  params: IStartTripLoadingParams;
  result: IStartTripLoadingResult;
}

const startTripLoadingIR: any = {"usedParamSet":{"startedAt":true,"tripId":true},"params":[{"name":"startedAt","required":true,"transform":{"type":"scalar"},"locs":[{"a":43,"b":53}]},{"name":"tripId","required":true,"transform":{"type":"scalar"},"locs":[{"a":79,"b":86}]}],"statement":"UPDATE trips\nSET actual_loading_start_at = :startedAt!::timestamptz\nWHERE id = :tripId!\nRETURNING actual_loading_start_at"};

/**
 * Query generated from SQL:
 * ```
 * UPDATE trips
 * SET actual_loading_start_at = :startedAt!::timestamptz
 * WHERE id = :tripId!
 * RETURNING actual_loading_start_at
 * ```
 */
export const startTripLoading = new PreparedQuery<IStartTripLoadingParams,IStartTripLoadingResult>(startTripLoadingIR);


/** 'StartPourJobLoading' parameters type */
export interface IStartPourJobLoadingParams {
  pourJobId: NumberOrString;
  startedAt: DateOrString;
}

/** 'StartPourJobLoading' return type */
export interface IStartPourJobLoadingResult {
  id: string;
}

/** 'StartPourJobLoading' query type */
export interface IStartPourJobLoadingQuery {
  params: IStartPourJobLoadingParams;
  result: IStartPourJobLoadingResult;
}

const startPourJobLoadingIR: any = {"usedParamSet":{"startedAt":true,"pourJobId":true},"params":[{"name":"startedAt","required":true,"transform":{"type":"scalar"},"locs":[{"a":58,"b":68}]},{"name":"pourJobId","required":true,"transform":{"type":"scalar"},"locs":[{"a":94,"b":104}]}],"statement":"UPDATE pour_jobs\nSET status = 'IN_PROGRESS', started_at = :startedAt!::timestamptz\nWHERE id = :pourJobId! AND status = 'PLANNED'\nRETURNING id"};

/**
 * Query generated from SQL:
 * ```
 * UPDATE pour_jobs
 * SET status = 'IN_PROGRESS', started_at = :startedAt!::timestamptz
 * WHERE id = :pourJobId! AND status = 'PLANNED'
 * RETURNING id
 * ```
 */
export const startPourJobLoading = new PreparedQuery<IStartPourJobLoadingParams,IStartPourJobLoadingResult>(startPourJobLoadingIR);


/** 'FinishTripLoading' parameters type */
export interface IFinishTripLoadingParams {
  departedAt: DateOrString;
  loadedVolumeM3: NumberOrString;
  tripId: NumberOrString;
}

/** 'FinishTripLoading' return type */
export interface IFinishTripLoadingResult {
  actual_departure_at: Date | null;
  loaded_volume_m3: number | null;
}

/** 'FinishTripLoading' query type */
export interface IFinishTripLoadingQuery {
  params: IFinishTripLoadingParams;
  result: IFinishTripLoadingResult;
}

const finishTripLoadingIR: any = {"usedParamSet":{"loadedVolumeM3":true,"departedAt":true,"tripId":true},"params":[{"name":"loadedVolumeM3","required":true,"transform":{"type":"scalar"},"locs":[{"a":75,"b":90}]},{"name":"departedAt","required":true,"transform":{"type":"scalar"},"locs":[{"a":119,"b":130}]},{"name":"tripId","required":true,"transform":{"type":"scalar"},"locs":[{"a":156,"b":163}]}],"statement":"UPDATE trips\nSET\n    status = 'IN_TRANSIT_TO_SITE',\n    loaded_volume_m3 = :loadedVolumeM3!,\n    actual_departure_at = :departedAt!::timestamptz\nWHERE id = :tripId!\nRETURNING loaded_volume_m3::int AS loaded_volume_m3, actual_departure_at"};

/**
 * Query generated from SQL:
 * ```
 * UPDATE trips
 * SET
 *     status = 'IN_TRANSIT_TO_SITE',
 *     loaded_volume_m3 = :loadedVolumeM3!,
 *     actual_departure_at = :departedAt!::timestamptz
 * WHERE id = :tripId!
 * RETURNING loaded_volume_m3::int AS loaded_volume_m3, actual_departure_at
 * ```
 */
export const finishTripLoading = new PreparedQuery<IFinishTripLoadingParams,IFinishTripLoadingResult>(finishTripLoadingIR);


