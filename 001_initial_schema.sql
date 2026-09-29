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
    technical_condition TEXT NOT NULL 
        CHECK (technical_condition IN ('operational', 'maintenance', 'out_of_service')),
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
    order_id BIGINT NOT NULL REFERENCES orders(id),
    site_id BIGINT NOT NULL REFERENCES construction_sites(id),
    concrete_mix_id BIGINT NOT NULL REFERENCES mixes_catalog(id),
    
    total_volume_m3 NUMERIC(6, 2) NOT NULL 
        CHECK (total_volume_m3 > 0),
    target_delivery_interval_minutes INTEGER NULL 
        CHECK (target_delivery_interval_minutes IS NULL OR target_delivery_interval_minutes > 0),
        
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
        (status != 'PAUSED' OR hold_reason IS NOT NULL) AND
        (status != 'CANCELLED' OR cancel_reason IS NOT NULL) AND
        (status != 'ABORTED' OR abort_reason IS NOT NULL)
    ),
    CONSTRAINT pour_job_dates_sequence_check CHECK (
        finished_at IS NULL OR started_at IS NULL OR finished_at >= started_at
    )
);

CREATE TABLE trips (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    pour_job_id BIGINT NOT NULL REFERENCES pour_jobs(id),
    vehicle_id BIGINT NULL REFERENCES vehicles(id),

    planned_volume_m3 NUMERIC(3, 1) NOT NULL 
        CHECK (planned_volume_m3 IN (2.0, 4.0, 6.0, 8.0)),
    loaded_volume_m3 NUMERIC(3, 1) NULL 
        CHECK (loaded_volume_m3 IS NULL OR (
            loaded_volume_m3 IN (2.0, 4.0, 6.0, 8.0) AND 
            loaded_volume_m3 <= planned_volume_m3
        )),

    status TEXT NOT NULL DEFAULT 'PLANNED'
        CHECK (status IN (
            'PLANNED', 
            'LOADING', 
            'IN_TRANSIT_TO_SITE', 
            'ARRIVED_AT_SITE', 
            'UNLOADING', 
            'RETURNING', 
            'COMPLETED', 
            'CANCELLED', 
            'FAILED'
        )),

    fail_reason TEXT NULL,

    -- Плановые границы
    planned_loading_start_at TIMESTAMPTZ NOT NULL,
    planned_site_arrival_at TIMESTAMPTZ NOT NULL,

    -- Динамический прогноз
    eta_to_site_at TIMESTAMPTZ NULL,

    -- Фактические отметки исполнения
    actual_loading_start_at TIMESTAMPTZ NULL,
    actual_departure_at TIMESTAMPTZ NULL,
    actual_site_arrival_at TIMESTAMPTZ NULL,
    actual_unload_start_at TIMESTAMPTZ NULL,
    actual_unload_end_at TIMESTAMPTZ NULL,
    finished_at TIMESTAMPTZ NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),

    CONSTRAINT trip_fail_reason_check CHECK (
        status != 'FAILED' OR fail_reason IS NOT NULL
    ),
    CONSTRAINT trip_vehicle_assigned_on_execution_check CHECK (
        status = 'PLANNED' OR status = 'CANCELLED' OR vehicle_id IS NOT NULL
    )
);

COMMIT;