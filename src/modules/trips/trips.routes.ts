import type { FastifyInstance } from "fastify";
import {
    ASSIGN_VEHICLE_TO_TRIP_FAILURE_RESPONSES,
    type AssignVehicleToTripFailureResponseBody,
    type AssignVehicleToTripOutcomeUnknownResponseBody,
} from "./trips.errors.js";
import type {
    InternalErrorBody,
    ValidationErrorBody,
} from "../../http/errors.js";

import { assignVehicleToTrip } from "./trips.service.js";
import {
    tripsSchema,
    type IAssignVehicleToTripRequest,
    type IAssignVehicleToTripResponse,
} from "./trips.schemas.js";

interface IReply {
    200: IAssignVehicleToTripResponse;
    "4xx": AssignVehicleToTripFailureResponseBody | ValidationErrorBody;
    "5xx": InternalErrorBody | AssignVehicleToTripOutcomeUnknownResponseBody;
}

async function tripsRoutes(fastify: FastifyInstance) {
    fastify.post<{
        Body: IAssignVehicleToTripRequest;
        Reply: IReply;
    }>("/trips/assign", { schema: tripsSchema }, async function (req, reply) {
        const tripId = req.body.trip_id;
        const pool = fastify.pg.pool;

        const result = await assignVehicleToTrip(pool, tripId);

        // todo result result
        if (result.result === "failure") {
            const apiError = ASSIGN_VEHICLE_TO_TRIP_FAILURE_RESPONSES[result.code];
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
