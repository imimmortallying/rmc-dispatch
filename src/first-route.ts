import type { FastifyInstance } from "fastify";
import { DatabaseError } from "pg";
import { API_ERRORS } from "./errors.js";

interface IAssignVehicleToTripRequest {
    trip_id: string;
}
// AND NOT EXISTS (
//  тут сделать задержку во время поиска автомобиля
// во время которой во второй вкладке назначить автомобиль на активный рейс
const selectVehicleForTripSql = `
   SELECT v.id
   FROM vehicles v
   WHERE v.vehicle_status = 'operational'
     AND NOT EXISTS (
         SELECT t.id
         FROM trips t
         WHERE t.vehicle_id = v.id
           AND t.status IN (
               'PLANNED', 'LOADING', 'IN_TRANSIT_TO_SITE',
               'ARRIVED_AT_SITE', 'UNLOADING', 'RETURNING'
           )
     )
   ORDER BY v.id
   LIMIT 1
   FOR UPDATE SKIP LOCKED;
   `;

const selectFoundVehicleSql = `
   SELECT id
   FROM trips
   WHERE vehicle_id = $1
     AND status IN (
         'PLANNED', 'LOADING', 'IN_TRANSIT_TO_SITE',
         'ARRIVED_AT_SITE', 'UNLOADING', 'RETURNING'
     );
     `;

const assignVehicleSql = `
   UPDATE trips
   SET vehicle_id = $1
   WHERE id = $2;
   `;

async function routes(fastify: FastifyInstance) {
    fastify.post<{ Body: IAssignVehicleToTripRequest }>(
        "/trips/assign",
        async function (req, reply) {
            let leftTries = 2;

            const tripId = req.body.trip_id;

            async function assignVehicle() {
                const client = await fastify.pg.connect();

                try {
                    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");

                    // 1. Проверяем сам рейс
                    const tripQuery = await client.query(
                        "SELECT id, vehicle_id FROM trips where id = $1 AND status = 'PLANNED' FOR UPDATE",
                        [tripId],
                    );

                    if (tripQuery.rowCount === 0) {
                        await client.query("ROLLBACK");
                        reply.send(API_ERRORS.NO_TRIP_FOUND);
                        return "failure";
                    }

                    if (tripQuery.rows[0].vehicle_id) {
                        await client.query("ROLLBACK");
                        reply.send(API_ERRORS.TRIP_ALREADY_ASSIGNED);
                        return "failure";
                    }

                    //2. поиск подходящего автомобиля
                    const availableVehicleQuery = await client.query(
                        selectVehicleForTripSql,
                    );

                    const vehicleId = availableVehicleQuery.rows[0]?.id;
                    req.log.info(
                        { rowCount: availableVehicleQuery.rowCount, vehicleId },
                        "found vehicle",
                    );

                    if (availableVehicleQuery.rowCount === 0) {
                        reply.send(API_ERRORS.NO_AVAILABLE_VEHICLE);
                        await client.query("ROLLBACK");
                        return "failure";
                    }

                    // тут нужно проверить id автомобиля из availableVehicleQuery

                    // Проверка найденного автомобиля, если он оказался недоступным для текущего рейса
                    // 3. т.к. пока происходил поиск автомобиля, он не был заблокирован, а когда нашелся, его уже назначили на другой рейс
                    const isVehicleAlreadyAssignedQuery = await client.query(
                        // нужен ts для rows[]
                        selectFoundVehicleSql,
                        // всегда массив?
                        [vehicleId],
                    );

                    req.log.info(
                        { rowCount: isVehicleAlreadyAssignedQuery.rowCount },
                        "re-examination",
                    );

                    if (
                        isVehicleAlreadyAssignedQuery.rowCount &&
                        isVehicleAlreadyAssignedQuery.rowCount > 0
                    ) {
                        await client.query("ROLLBACK");
                        leftTries = leftTries - 1;
                        return "retry";
                    }

                    await client.query(assignVehicleSql, [vehicleId, tripId]);

                    await client.query("COMMIT");
                    // успешно возвращаем
                    reply.send({
                        statusCode: 200,
                        trip_id: tripId,
                        vehicle_id: vehicleId,
                    });
                    return "success";
                } catch (error) {
                    await client.query("ROLLBACK");
                    return "failure";
                    // throw error;
                } finally {
                    client.release();
                }
            }

            while (leftTries > 0) {
                const result = await assignVehicle();

                if (result === "success" || result === "failure") {
                    break;
                }
            }

            if (leftTries === 0) {
                reply.send(API_ERRORS.NOT_SUCCESSFUL);
            }
            return;
        },
    );
}

export default routes;
