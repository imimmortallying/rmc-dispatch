export class QueryResultError extends Error {
    constructor(queryName: string) {
        super(`Неожиданный результат SQL-запроса ${queryName}`);
        this.name = "QueryResultError";
    }
}

// Пустой результат допустим только для поиска. Несколько строк вместо одной — ошибка контракта.
export function optionalRow<Row>(rows: Row[], queryName: string): Row | undefined {
    if (rows.length > 1) {
        throw new QueryResultError(queryName);
    }
    return rows[0];
}

// Для расчёта или записи, которые обязаны вернуть одну строку.
export function requiredRow<Row>(rows: Row[], queryName: string): Row {
    const row = optionalRow(rows, queryName);
    if (row === undefined) {
        throw new QueryResultError(queryName);
    }
    return row;
}
