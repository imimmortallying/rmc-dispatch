import type { FastifyInstance } from "fastify";

async function routes(fastify: FastifyInstance) {
    fastify.get<{ Params: { id: string } }>(
        "/vehicles-status/:id",
        function (req, reply) {
            fastify.pg.query(
                "SELECT vehicle_status FROM vehicles WHERE id=$1",
                [req.params.id],
                function onResult(err, result) {
                    reply.send(err || result);
                },
            );
        },
    );
}

export default routes;
