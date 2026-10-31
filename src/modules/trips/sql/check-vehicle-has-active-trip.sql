/* @name CheckVehicleHasActiveTrip */
SELECT EXISTS( -- EXISTS не возвращает NULL; ! в псевдониме уточняет тип для PgTyped.
    SELECT id
    FROM trips
    WHERE
        vehicle_id = :vehicleId!
        AND status IN (
            'PLANNED', 'LOADING', 'IN_TRANSIT_TO_SITE',
            'ARRIVED_AT_SITE', 'UNLOADING', 'RETURNING'
        )
) AS "is_assigned!";
