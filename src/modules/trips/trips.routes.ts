import type { FastifyInstance } from "fastify";
import {
    ASSIGN_VEHICLE_TO_TRIP_FAILURE_RESPONSES,
    type AssignVehicleToTripFailureResponseBody,
    type AssignVehicleToTripOutcomeUnknownResponseBody,
    CREATE_TRIP_FAILURE_RESPONSES,
    CREATE_TRIP_OUTCOME_UNKNOWN_RESPONSE,
    type CreateTripFailureResponseBody,
} from "./trips.errors.js";
import type {
    InternalErrorBody,
    ValidationErrorBody,
} from "../../http/errors.js";

import { assignVehicleToTrip, createTrip } from "./trips.service.js";
import {
    tripsSchema,
    type IAssignVehicleToTripRequest,
    type IAssignVehicleToTripResponse,
    createTripSchema,
    type CreateTripRequest,
    type CreateTripResponse,
} from "./trips.schemas.js";

async function tripsRoutes(fastify: FastifyInstance) {
    fastify.post<{
        Body: CreateTripRequest;
        Reply: {
            201: CreateTripResponse;
            "4xx": CreateTripFailureResponseBody | ValidationErrorBody;
            "5xx":
                | InternalErrorBody
                | typeof CREATE_TRIP_OUTCOME_UNKNOWN_RESPONSE.body;
        };
    }>("/trips", { schema: createTripSchema }, async function (req, reply) {
        const result = await createTrip(fastify.pg.pool, req.body);

        if (result.ok) {
            return reply.status(201).send(result.trip);
        }

        if (result.code === "POUR_JOB_VOLUME_EXCEEDED") {
            const failure =
                CREATE_TRIP_FAILURE_RESPONSES.POUR_JOB_VOLUME_EXCEEDED;

            return reply.status(failure.status).send({
                code: failure.body.code,
                message: failure.body.message,
                remaining_volume_m3: result.remainingVolumeM3,
            });
        }

        const failure = CREATE_TRIP_FAILURE_RESPONSES[result.code];
        return reply.status(failure.status).send(failure.body);
    });

    fastify.post<{
        Body: IAssignVehicleToTripRequest;
        Reply: {
            200: IAssignVehicleToTripResponse;
            "4xx": AssignVehicleToTripFailureResponseBody | ValidationErrorBody;
            "5xx":
                | InternalErrorBody
                | AssignVehicleToTripOutcomeUnknownResponseBody;
        };
    }>("/trips/assign", { schema: tripsSchema }, async function (req, reply) {
        const tripId = req.body.trip_id;
        const pool = fastify.pg.pool;

        const result = await assignVehicleToTrip(pool, tripId);

        if (!result.ok) {
            const apiError =
                ASSIGN_VEHICLE_TO_TRIP_FAILURE_RESPONSES[result.code];
            return reply.status(apiError.status).send(apiError.body);
        } else {
            reply.status(200).send({
                trip_id: result.tripId,
                vehicle_id: result.vehicleId,
            });
        }
    });
}

export default tripsRoutes;
