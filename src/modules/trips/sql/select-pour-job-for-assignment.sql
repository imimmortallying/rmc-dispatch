/* @name SelectPourJobForAssignment */
SELECT
    id,
    status
FROM pour_jobs
WHERE
    id = (
        SELECT pour_job_id
        FROM trips
        WHERE id = :tripId!
    )
FOR UPDATE;
