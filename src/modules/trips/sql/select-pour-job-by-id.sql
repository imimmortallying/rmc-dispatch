/* @name SelectPourJobById */
SELECT
    id,
    status
FROM pour_jobs
WHERE id = :pourJobId!
FOR UPDATE;
