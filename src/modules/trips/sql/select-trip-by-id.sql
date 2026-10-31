/* @name SelectTripById */
SELECT
    id,
    pour_job_id,
    vehicle_id,
    planned_volume_m3,
    status
FROM trips
WHERE id = :tripId!
FOR UPDATE;
