/* @name AssignVehicleToTrip */
UPDATE trips
SET vehicle_id = :vehicleId!
WHERE id = :tripId!
RETURNING id, vehicle_id;
