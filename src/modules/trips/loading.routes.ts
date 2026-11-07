import type { FastifyInstance } from "fastify";
import {
    LOADING_FAILURE_RESPONSES,
    type LoadingFailureBody,
} from "./loading.errors.js";
import { acceptTripLoading } from "./services/accept-trip-loading.js";
import { startTripLoading } from "./services/start-trip-loading.js";
import { finishTripLoading } from "./services/finish-trip-loading.js";
import {
    acceptLoadingSchema,
    startLoadingSchema,
    finishLoadingSchema,
    type LoadingRequest,
    type FinishLoadingRequest,
    type AcceptLoadingResponse,
    type StartLoadingResponse,
    type FinishLoadingResponse,
} from "./loading.schemas.js";

export default async function loadingRoutes(fastify: FastifyInstance) {
    fastify.post<{
        Body: LoadingRequest;
        Reply: {
            200: AcceptLoadingResponse;
            "4xx": LoadingFailureBody;
        };
    }>(
        "/trips/loading/accept",
        {
            schema: acceptLoadingSchema,
        },
        async (req, reply) => {
            const result = await acceptTripLoading(
                fastify.pg.pool,
                req.body.trip_id,
            );
            if (result.ok) return reply.status(200).send(result.trip);
            const failure = LOADING_FAILURE_RESPONSES[result.code];
            return reply.status(failure.status).send(failure.body);
        },
    );

    fastify.post<{
        Body: LoadingRequest;
        Reply: {
            200: StartLoadingResponse;
            "4xx": LoadingFailureBody;
        };
    }>(
        "/trips/loading/start",
        {
            schema: startLoadingSchema,
        },
        async (req, reply) => {
            const result = await startTripLoading(
                fastify.pg.pool,
                req.body.trip_id,
            );
            if (result.ok) return reply.status(200).send(result.trip);
            const failure = LOADING_FAILURE_RESPONSES[result.code];
            return reply.status(failure.status).send(failure.body);
        },
    );

    fastify.post<{
        Body: FinishLoadingRequest;
        Reply: {
            200: FinishLoadingResponse;
            "4xx": LoadingFailureBody;
        };
    }>(
        "/trips/loading/finish",
        {
            schema: finishLoadingSchema,
        },
        async (req, reply) => {
            const result = await finishTripLoading(fastify.pg.pool, req.body);
            if (result.ok) return reply.status(200).send(result.trip);
            const failure = LOADING_FAILURE_RESPONSES[result.code];
            return reply.status(failure.status).send(failure.body);
        },
    );
}
