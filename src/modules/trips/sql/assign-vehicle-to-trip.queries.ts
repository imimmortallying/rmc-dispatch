/** Types generated for queries found in "src/modules/trips/sql/assign-vehicle-to-trip.sql" */
import { PreparedQuery } from '@pgtyped/runtime';

export type NumberOrString = number | string;

/** 'AssignVehicleToTrip' parameters type */
export interface IAssignVehicleToTripParams {
  tripId: NumberOrString;
  vehicleId: NumberOrString;
}

/** 'AssignVehicleToTrip' return type */
export interface IAssignVehicleToTripResult {
  id: string;
  vehicle_id: string | null;
}

/** 'AssignVehicleToTrip' query type */
export interface IAssignVehicleToTripQuery {
  params: IAssignVehicleToTripParams;
  result: IAssignVehicleToTripResult;
}

const assignVehicleToTripIR: any = {"usedParamSet":{"vehicleId":true,"tripId":true},"params":[{"name":"vehicleId","required":true,"transform":{"type":"scalar"},"locs":[{"a":30,"b":40}]},{"name":"tripId","required":true,"transform":{"type":"scalar"},"locs":[{"a":53,"b":60}]}],"statement":"UPDATE trips\nSET vehicle_id = :vehicleId!\nWHERE id = :tripId!\nRETURNING id, vehicle_id"};

/**
 * Query generated from SQL:
 * ```
 * UPDATE trips
 * SET vehicle_id = :vehicleId!
 * WHERE id = :tripId!
 * RETURNING id, vehicle_id
 * ```
 */
export const assignVehicleToTrip = new PreparedQuery<IAssignVehicleToTripParams,IAssignVehicleToTripResult>(assignVehicleToTripIR);


