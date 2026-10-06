BEGIN;

DROP TABLE IF EXISTS trips CASCADE;
DROP TABLE IF EXISTS pour_jobs CASCADE;
DROP TABLE IF EXISTS orders CASCADE;
DROP TABLE IF EXISTS mixes_catalog CASCADE;
DROP TABLE IF EXISTS vehicles CASCADE;
DROP TABLE IF EXISTS construction_sites CASCADE;

CREATE TABLE construction_sites (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    address TEXT NOT NULL,
    latitude DOUBLE PRECISION NOT NULL
    CHECK (latitude BETWEEN -90.0 AND 90.0),
    longitude DOUBLE PRECISION NOT NULL
    CHECK (longitude BETWEEN -180.0 AND 180.0),
    standard_travel_time_minutes INTEGER NOT NULL
    CHECK (standard_travel_time_minutes > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE vehicles (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    plate_number TEXT NOT NULL UNIQUE
    CHECK (plate_number ~ '^[АВЕКМНОРСТУХ][0-9]{3}[АВЕКМНОРСТУХ]{2}[0-9]{2,3}$'),
    capacity_m3 NUMERIC(3, 1) NOT NULL
    CHECK (capacity_m3 > 0 AND capacity_m3 <= 15.0),
    vehicle_status TEXT NOT NULL
    CHECK (vehicle_status IN ('operational', 'maintenance', 'out_of_service')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE mixes_catalog (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    b NUMERIC(4, 1) NOT NULL,
    f INTEGER NOT NULL,
    w INTEGER NOT NULL,
    p INTEGER NOT NULL,
    max_mix_age_minutes INTEGER NOT NULL DEFAULT 90
    CHECK (max_mix_age_minutes BETWEEN 30 AND 240),
    is_available BOOLEAN NOT NULL DEFAULT true,
    CONSTRAINT mixes_catalog_spec_unique UNIQUE (b, f, w, p)
);

CREATE TABLE orders (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_number TEXT NOT NULL UNIQUE,
    customer_name TEXT NOT NULL,
    total_volume_m3 NUMERIC(8, 2) NOT NULL
    CHECK (total_volume_m3 > 0),
    status TEXT NOT NULL DEFAULT 'CREATED'
    CHECK (status IN ('CREATED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE pour_jobs (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id BIGINT NOT NULL REFERENCES orders (id),
    site_id BIGINT NOT NULL REFERENCES construction_sites (id),
    concrete_mix_id BIGINT NOT NULL REFERENCES mixes_catalog (id),

    total_volume_m3 NUMERIC(6, 2) NOT NULL
    CHECK (total_volume_m3 > 0),
    target_delivery_interval_minutes INTEGER NULL
    CHECK (target_delivery_interval_minutes IS null OR target_delivery_interval_minutes > 0),

    status TEXT NOT NULL DEFAULT 'PLANNED'
    CHECK (status IN ('PLANNED', 'IN_PROGRESS', 'PAUSED', 'COMPLETED', 'CANCELLED', 'ABORTED')),

    hold_reason TEXT NULL,
    cancel_reason TEXT NULL,
    abort_reason TEXT NULL,

    planned_start_at TIMESTAMPTZ NOT NULL,
    started_at TIMESTAMPTZ NULL,
    finished_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT pour_job_reasons_check CHECK (
        (status != 'PAUSED' OR hold_reason IS NOT null)
        AND (status != 'CANCELLED' OR cancel_reason IS NOT null)
        AND (status != 'ABORTED' OR abort_reason IS NOT null)
    ),
    CONSTRAINT pour_job_dates_sequence_check CHECK (
        finished_at IS null OR started_at IS null OR finished_at >= started_at
    )
);

CREATE TABLE trips (
    id BIGINT NOT NULL GENERATED ALWAYS AS IDENTITY (INCREMENT 1 MINVALUE 1 MAXVALUE 9223372036854775807 CACHE 1),
    pour_job_id BIGINT NOT NULL,
    vehicle_id BIGINT,

    -- Объёмы и состояние рейса
    planned_volume_m3 NUMERIC(3, 1) NOT NULL,
    loaded_volume_m3 NUMERIC(3, 1),
    status TEXT COLLATE pg_catalog."default" NOT NULL DEFAULT 'PLANNED'::TEXT,
    fail_reason TEXT COLLATE pg_catalog."default",

    -- Плановые границы
    planned_loading_start_at TIMESTAMP WITH TIME ZONE NOT NULL,
    planned_site_arrival_at TIMESTAMP WITH TIME ZONE NOT NULL,

    -- Динамический прогноз
    eta_to_site_at TIMESTAMP WITH TIME ZONE,

    -- Фактические отметки исполнения
    actual_loading_start_at TIMESTAMP WITH TIME ZONE,
    actual_departure_at TIMESTAMP WITH TIME ZONE,
    actual_site_arrival_at TIMESTAMP WITH TIME ZONE,
    actual_unload_start_at TIMESTAMP WITH TIME ZONE,
    actual_unload_end_at TIMESTAMP WITH TIME ZONE,
    finished_at TIMESTAMP WITH TIME ZONE,

    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),

    -- Ключи и связи
    CONSTRAINT trips_pkey PRIMARY KEY (id),
    CONSTRAINT trips_pour_job_id_fkey FOREIGN KEY (pour_job_id)
    REFERENCES public.pour_jobs (id) MATCH SIMPLE
    ON UPDATE NO ACTION
    ON DELETE NO ACTION,
    CONSTRAINT trips_vehicle_id_fkey FOREIGN KEY (vehicle_id)
    REFERENCES public.vehicles (id) MATCH SIMPLE
    ON UPDATE NO ACTION
    ON DELETE NO ACTION,

    -- Ограничения объёмов и состояний
    CONSTRAINT trips_planned_volume_m3_check CHECK (planned_volume_m3 = any(ARRAY[2.0, 4.0, 6.0, 8.0])),
    CONSTRAINT trips_check CHECK (
        loaded_volume_m3 IS null
        OR (loaded_volume_m3 = any(ARRAY[2.0, 4.0, 6.0, 8.0])) AND loaded_volume_m3 <= planned_volume_m3
    ),
    CONSTRAINT trips_status_check CHECK (
        status
        = any(
            ARRAY[
                'PLANNED'::TEXT,
                'LOADING'::TEXT,
                'IN_TRANSIT_TO_SITE'::TEXT,
                'ARRIVED_AT_SITE'::TEXT,
                'UNLOADING'::TEXT,
                'RETURNING'::TEXT,
                'COMPLETED'::TEXT,
                'CANCELLED'::TEXT,
                'FAILED'::TEXT
            ]
        )
    ),
    CONSTRAINT trip_fail_reason_check CHECK (status != 'FAILED'::TEXT OR fail_reason IS NOT null),
    CONSTRAINT trip_vehicle_assigned_on_execution_check CHECK (
        status = 'PLANNED'::TEXT OR status = 'CANCELLED'::TEXT OR vehicle_id IS NOT null
    ),
    CONSTRAINT trips_loaded_volume_m3_check CHECK (
        (
            status
            != all(
                ARRAY[
                    'IN_TRANSIT_TO_SITE'::TEXT,
                    'ARRIVED_AT_SITE'::TEXT,
                    'UNLOADING'::TEXT,
                    'RETURNING'::TEXT,
                    'COMPLETED'::TEXT
                ]
            )
        )
        OR loaded_volume_m3 IS NOT null
    )
);

-- Инвариант БД
CREATE UNIQUE INDEX only_one_active_loading_trip_idx
ON trips ((status))
WHERE status = 'LOADING';

COMMIT;
