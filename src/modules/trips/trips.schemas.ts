import type { FromSchema, JSONSchema } from "json-schema-to-ts";
import {
    POSITIVE_BIGINT_FORMAT_NAME,
    POSITIVE_BIGINT_PATTERN,
} from "../../http/validation/positive-bigint.js";

export interface IAssignVehicleToTripResponse {
    trip_id: string;
    vehicle_id: string;
}

const bodyJsonSchema = {
    type: "object",
    required: ["trip_id"],
    properties: {
        trip_id: {
            type: "string",
            pattern: POSITIVE_BIGINT_PATTERN,
            format: POSITIVE_BIGINT_FORMAT_NAME,
        },
    },
    additionalProperties: false,
} as const satisfies JSONSchema;

export type IAssignVehicleToTripRequest = FromSchema<typeof bodyJsonSchema>;

export const assignVehicleToTripSchema = {
    body: bodyJsonSchema,
};

const createTripBodySchema = {
    type: "object",
    required: [
        "pour_job_id",
        "planned_volume_m3",
        "planned_loading_start_at",
        "planned_site_arrival_at",
    ],
    properties: {
        pour_job_id: {
            type: "string",
            pattern: POSITIVE_BIGINT_PATTERN,
            format: POSITIVE_BIGINT_FORMAT_NAME,
        },
        planned_volume_m3: {
            type: "number",
            enum: [2, 4, 6, 8],
        },
        planned_loading_start_at: {
            type: "string",
            format: "date-time",
        },
        planned_site_arrival_at: {
            type: "string",
            format: "date-time",
        },
    },
    additionalProperties: false,
} as const satisfies JSONSchema;

const createTripResponseSchema = {
    type: "object",
    required: [
        "trip_id",
        "pour_job_id",
        "status",
        "vehicle_id",
        "planned_volume_m3",
        "planned_loading_start_at",
        "planned_site_arrival_at",
    ],
    properties: {
        trip_id: {
            type: "string",
        },
        pour_job_id: {
            type: "string",
        },
        status: {
            const: "PLANNED",
        },
        vehicle_id: {
            type: "null",
        },
        planned_volume_m3: {
            type: "number",
            enum: [2, 4, 6, 8],
        },
        planned_loading_start_at: {
            type: "string",
            format: "date-time",
        },
        planned_site_arrival_at: {
            type: "string",
            format: "date-time",
        },
    },
    additionalProperties: false,
} as const satisfies JSONSchema;

export type CreateTripRequest = FromSchema<typeof createTripBodySchema>;
export type CreateTripResponse = FromSchema<typeof createTripResponseSchema>;
export const createTripSchema = {
    body: createTripBodySchema,
    response: {
        201: createTripResponseSchema,
    },
};
