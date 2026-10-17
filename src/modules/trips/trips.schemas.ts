import type { FromSchema, JSONSchema } from "json-schema-to-ts";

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
            pattern: "^[1-9][0-9]*$",
            format: "positive-bigint",
        },
    },
    additionalProperties: false,
} as const satisfies JSONSchema;

export type IAssignVehicleToTripRequest = FromSchema<typeof bodyJsonSchema>;

export const tripsSchema = {
    body: bodyJsonSchema,
};
