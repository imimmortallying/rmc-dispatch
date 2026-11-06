import type { FromSchema, JSONSchema } from "json-schema-to-ts";
import {
    POSITIVE_BIGINT_FORMAT_NAME,
    POSITIVE_BIGINT_PATTERN,
} from "../../http/validation/positive-bigint.js";

const loadingBodySchema = {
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

export type LoadingRequest = FromSchema<typeof loadingBodySchema>;

export interface AcceptLoadingResponse {
    trip_id: string;
    vehicle_id: string;
    status: "LOADING";
    actual_loading_start_at: null;
}

export const acceptLoadingSchema = {
    body: loadingBodySchema,
};

export interface StartLoadingResponse {
    trip_id: string;
    vehicle_id: string;
    status: "LOADING";
    actual_loading_start_at: string;
}

export const startLoadingSchema = {
    body: loadingBodySchema,
};

const finishLoadingBodySchema = {
    ...loadingBodySchema,
    required: ["trip_id", "loaded_volume_m3"],
    properties: {
        ...loadingBodySchema.properties,
        loaded_volume_m3: {
            type: "number",
            enum: [2, 4, 6, 8],
        },
    },
} as const satisfies JSONSchema;

export type FinishLoadingRequest = FromSchema<typeof finishLoadingBodySchema>;

export interface FinishLoadingResponse {
    trip_id: string;
    vehicle_id: string;
    status: "IN_TRANSIT_TO_SITE";
    loaded_volume_m3: number;
    actual_departure_at: string;
}

export const finishLoadingSchema = {
    body: finishLoadingBodySchema,
};
