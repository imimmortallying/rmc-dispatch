// Проверяет, содержит ли объект Date корректный момент времени.
// getTime() возвращает число миллисекунд от 1970-01-01 UTC, а для Invalid Date — NaN.
// Number.isFinite() принимает только конечное число, поэтому для NaN вернёт false.
// Проверка нужна перед сравнением дат и toISOString(), который для Invalid Date выбрасывает ошибку.
// Формат исходной строки и бизнес-правила расписания эта функция не проверяет.
export function isValidDate(date: Date): boolean {
    return Number.isFinite(date.getTime());
}
