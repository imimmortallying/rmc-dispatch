/* @name SelectRemainingVolume */
SELECT
    remaining_volume_m3,
    remaining_volume_m3 >= :volume!::numeric AS fits
FROM (
    SELECT
        p.total_volume_m3 - COALESCE(
            (
                SELECT
                    SUM(
                        CASE
                            WHEN t.status IN ('PLANNED', 'LOADING') THEN t.planned_volume_m3
                            ELSE t.loaded_volume_m3
                        END
                    )
                FROM trips t
                WHERE t.pour_job_id = p.id AND t.status NOT IN ('CANCELLED', 'FAILED')
            ),
            0
        ) AS remaining_volume_m3
    FROM pour_jobs p
    WHERE p.id = :pourJobId!
) AS allocation;
