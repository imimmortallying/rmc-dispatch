/* @name SelectTripForLoading */
SELECT
    id,
    pour_job_id,
    vehicle_id,
    status,
    planned_volume_m3::int AS planned_volume_m3,
    planned_loading_start_at,
    actual_loading_start_at
FROM trips
WHERE id = :tripId!
FOR UPDATE;

/* @name SelectLoadingVehicle */
SELECT
    id,
    vehicle_status
FROM vehicles
WHERE id = :vehicleId!
FOR UPDATE;

/* @name SelectLoadingQueue */
SELECT
    (
        SELECT id FROM trips
        WHERE status = 'PLANNED' AND vehicle_id IS NOT NULL
        ORDER BY planned_loading_start_at, id
        LIMIT 1
    ) AS first_trip_id,
    EXISTS(
        SELECT 1 FROM trips
        WHERE status = 'LOADING'
    ) AS post_busy;

/* @name AcceptTripForLoading */
UPDATE trips
SET status = 'LOADING'
WHERE id = :tripId!
RETURNING id;

/* @name StartTripLoading */
UPDATE trips
SET actual_loading_start_at = :startedAt!::timestamptz
WHERE id = :tripId!
RETURNING actual_loading_start_at;

/* @name StartPourJobLoading */
UPDATE pour_jobs
SET status = 'IN_PROGRESS', started_at = :startedAt!::timestamptz
WHERE id = :pourJobId! AND status = 'PLANNED'
RETURNING id;

/* @name FinishTripLoading */
UPDATE trips
SET
    status = 'IN_TRANSIT_TO_SITE',
    loaded_volume_m3 = :loadedVolumeM3!,
    actual_departure_at = :departedAt!::timestamptz
WHERE id = :tripId!
RETURNING loaded_volume_m3::int AS loaded_volume_m3, actual_departure_at;
