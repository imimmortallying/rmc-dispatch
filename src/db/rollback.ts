import type { PoolClient } from "pg";

export class RollbackError extends Error {
    constructor(cause: unknown) {
        super("Ошибка операции и последующего отката", {
            cause,
        });
        this.name = "RollbackError";
    }
}

export const rollback = async (client: PoolClient) => {
    try {
        await client.query("ROLLBACK");
    } catch (rollbackError) {
        throw new RollbackError(rollbackError);
    }
};
