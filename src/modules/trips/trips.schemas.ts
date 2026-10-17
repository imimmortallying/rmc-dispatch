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

export const tripsSchema = {
    body: bodyJsonSchema,
};
