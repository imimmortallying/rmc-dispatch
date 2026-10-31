/* @name InsertPlannedTrip */
INSERT INTO trips (
    pour_job_id,
    planned_volume_m3,
    planned_loading_start_at,
    planned_site_arrival_at,
    status,
    vehicle_id
)
VALUES (
    :pourJobId!,
    :plannedVolumeM3!,
    :plannedLoadingStartAt!,
    :plannedSiteArrivalAt!,
    'PLANNED',
    null
)
RETURNING
    id,
    pour_job_id,
    status,
    vehicle_id,
    planned_volume_m3::integer AS planned_volume_m3,
    planned_loading_start_at,
    planned_site_arrival_at;
