-- UPDATE trips
-- SET status = '123'
-- WHERE id = 4

-- SELECT vehicle_id FROM trips
-- WHERE id = 44

-- UPDATE vehicles SET plate_number = '123' WHERE id=2

-- INSERT INTO trips (
--     pour_job_id,
--     -- vehicle_id,
--     planned_volume_m3,
--     planned_loading_start_at,
--     planned_site_arrival_at
-- )
-- VALUES (
--     3,
--     -- 9,
--     8,
--     '2026-10-04 01:44:24+00',
--     '2026-10-04 04:44:24+00'
-- )

-- UPDATE vehicles
-- SET vehicle_status = 'operational'
-- WHERE id = 10

-- UPDATE vehicles
-- SET vehicle_status = 'operational'
-- WHERE id = 9

-- UPDATE trips
-- SET vehicle_id = null
-- WHERE id = 17

-- INSERT INTO vehicles (capacity_m3, plate_number, vehicle_status)
-- VALUES (8, 'А133ХР12', 'operational')

-- SELECT v.id
-- FROM vehicles v
-- WHERE
--     v.vehicle_status = 'operational'
--     AND NOT EXISTS (
--         SELECT t.id
--         FROM trips t
--         WHERE
--             t.vehicle_id = v.id
--             AND t.status IN (
--                 'PLANNED', 'LOADING', 'IN_TRANSIT_TO_SITE',
--                 'ARRIVED_AT_SITE', 'UNLOADING', 'RETURNING'
--             )
--             AND v.capacity_m3 >= t.planned_volume_m3
--     )
-- FOR UPDATE SKIP LOCKED;

-- нужно найти сумму объемов, учитывая статусы

-- SELECT total_volume_m3 FROM pour_jobs WHERE id = $1

-- если делать вычитание, то получим число, которое можно будет
-- показывать в ui диспетчеру
-- SELECT
--     allocation.remaining_volume_m3,
--     allocation.remaining_volume_m3 >= $2 AS fits
-- FROM (
--     SELECT
--         (
--             SELECT p.total_volume_m3 FROM pour_jobs p
--             WHERE p.id = 3
--         ) - COALESCE(
--             SUM(
--                 CASE
--                     WHEN t.status IN ('PLANNED', 'LOADING') THEN t.planned_volume_m3
--                     ELSE t.loaded_volume_m3
--                 END
--             ), 0
--         ) AS remaining_volume_m3
--     FROM trips t
--     WHERE t.pour_job_id = 3 AND t.status NOT IN ('CANCELLED', 'FAILED')
-- ) AS allocation

-- из требуемого общего объема нужна вычесть сумму

-- SELECT
--     remaining_volume_m3,
--     remaining_volume_m3 >= $2::numeric AS fits
-- FROM (
--     SELECT
--         p.total_volume_m3 - COALESCE((
--             SELECT
--                 SUM(
--                     CASE
--                         WHEN t.status IN ('PLANNED', 'LOADING') THEN t.planned_volume_m3
--                         ELSE t.loaded_volume_m3
--                     END
--                 )
--             FROM trips t
--             WHERE t.pour_job_id = p.id AND t.status NOT IN ('CANCELLED', 'FAILED')
--         ), 0) AS remaining_volume_m3
--     FROM pour_jobs p
--     WHERE p.id = $1
-- ) AS allocation

-- INSERT INTO trips (
--     pour_job_id,
--     planned_volume_m3,
--     planned_loading_start_at,
--     planned_site_arrival_at,
--     status,
--     vehicle_id
-- )
-- VALUES ($1, $2, $3, $4, 'PLANNED', null)
-- RETURNING id

SELECT
    t.id,
    t.status = 'PLANNED' AS "isPlanned",
    t.vehicle_id IS NOT NULL
    AND (
        SELECT v.vehicle_status = 'operational'
        FROM vehicles v
        WHERE v.id = 10
    ) IS TRUE AS "isOperational"
FROM trips t
WHERE t.id = 17 FOR UPDATE

-- что делать, если автомобиль заехал под загрузку, но сломался.
--  Но загрузка еще не началась
-- если заблокируем автомобиль,
--  то автомобиль не сможет поменять свой статус на out_of_service,
-- тогда он будет загружен, хотя этой загрузки можно избежать
-- если не блокировать, то автомобиль
-- теоретически может быть переназначен на другой рейс

-- еще, возможно, следует продумать порядок
-- назначения автомобилей. Не должно быть механизма,
-- который бы взял и поменял автомобиль у текущей поездки
-- т.е. нельзя просто поменять у
-- текущего рейса автомобиль на null или какой-то другой.
-- Должен быть определенный порядок
-- может, тогда получится не
-- блокировать автомобиль и это будет безопасно
-- SELECT id, vehicle_status FROM vehicles WHERE id = vehicle_id FOR UPDATE

-- SELECT vehicle_status = 'operational' AS "isOperational" FROM vehicles
-- WHERE id = $1
