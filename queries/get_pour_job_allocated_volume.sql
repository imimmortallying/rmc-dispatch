-- Распределённый объём одной заливки, включая резерв будущих рейсов.
-- Результат: одна строка current_load_m3; при отсутствии учитываемых рейсов — 0.
-- pour_job_id = 3 — пример для ручного запуска. Сервис передаст нужный id параметром.
-- При создании рейса выполнять после блокировки pour_jobs, в той же транзакции.
SELECT
    COALESCE(
        SUM(
            CASE
                WHEN status = 'PLANNED' THEN planned_volume_m3
                WHEN status = 'LOADING' THEN planned_volume_m3
                WHEN status = 'IN_TRANSIT_TO_SITE' THEN loaded_volume_m3
                WHEN status = 'ARRIVED_AT_SITE' THEN loaded_volume_m3
                WHEN status = 'UNLOADING' THEN loaded_volume_m3
                WHEN status = 'RETURNING' THEN loaded_volume_m3
                WHEN status = 'COMPLETED' THEN loaded_volume_m3
            END
        ),
        0
    ) AS current_load_m3
FROM trips
WHERE pour_job_id = 3 AND status NOT IN ('FAILED', 'CANCELLED');
