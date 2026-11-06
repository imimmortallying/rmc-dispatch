import type { FastifyInstance } from "fastify";
import {
    ASSIGN_VEHICLE_TO_TRIP_FAILURE_RESPONSES,
    type AssignVehicleToTripFailureResponseBody,
    CREATE_TRIP_FAILURE_RESPONSES,
    type CreateTripFailureResponseBody,
} from "./trips.errors.js";

import { assignVehicleToTrip } from "./services/assign-vehicle-to-trip.js";
import { createTrip } from "./services/create-trip.js";
import loadingRoutes from "./loading.routes.js";
import {
    assignVehicleToTripSchema,
    type IAssignVehicleToTripRequest,
    type IAssignVehicleToTripResponse,
    createTripSchema,
    type CreateTripRequest,
    type CreateTripResponse,
} from "./trips.schemas.js";

async function tripsRoutes(fastify: FastifyInstance) {
    fastify.register(loadingRoutes);
    fastify.post<{
        Body: CreateTripRequest;
        Reply: {
            201: CreateTripResponse;
            "4xx": CreateTripFailureResponseBody;
        };
    }>(
        "/trips",
        {
            schema: createTripSchema,
        },
        async function (req, reply) {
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
        },
    );

    fastify.post<{
        Body: IAssignVehicleToTripRequest;
        Reply: {
            200: IAssignVehicleToTripResponse;
            "4xx": AssignVehicleToTripFailureResponseBody;
        };
    }>(
        "/trips/assign",
        {
            schema: assignVehicleToTripSchema,
        },
        async function (req, reply) {
            const tripId = req.body.trip_id;
            const pool = fastify.pg.pool;

            const result = await assignVehicleToTrip(pool, tripId);

            if (result.ok) {
                return reply.status(200).send(result.assignment);
            }

            const failure =
                ASSIGN_VEHICLE_TO_TRIP_FAILURE_RESPONSES[result.code];
            return reply.status(failure.status).send(failure.body);
        },
    );
}

export default tripsRoutes;
