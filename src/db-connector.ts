import fastifyPlugin from "fastify-plugin";
import fastifyPostgres from "@fastify/postgres";
import type { FastifyInstance } from "fastify";

async function dbConnector(fastify: FastifyInstance) {
    fastify.register(fastifyPostgres);
}

export default fastifyPlugin(dbConnector);
