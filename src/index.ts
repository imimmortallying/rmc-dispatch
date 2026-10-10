import Fastify from "fastify";
import dbConnector from "./db-connector.js";
import routes from "./first-route.js";

const app = Fastify({
    logger: true,
});

app.register(dbConnector);
app.register(routes);
// глобальный обработчик
// app.setErrorHandler

app.listen({ port: 3000 }, function (err, address) {
    if (err) {
        app.log.error(err);
        process.exit(1);
    }
});
