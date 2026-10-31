/* @name SelectAvailableVehicle */
SELECT v.id
FROM vehicles v
WHERE
    v.vehicle_status = 'operational'
    AND v.capacity_m3 >= :plannedVolumeM3!
    AND NOT EXISTS (
        SELECT t.id
        FROM trips t
        WHERE
            t.vehicle_id = v.id
            AND t.status IN (
                'PLANNED', 'LOADING', 'IN_TRANSIT_TO_SITE',
                'ARRIVED_AT_SITE', 'UNLOADING', 'RETURNING'
            )
    )
ORDER BY v.id
LIMIT 1
FOR UPDATE SKIP LOCKED;
