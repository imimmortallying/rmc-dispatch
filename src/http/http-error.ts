export interface HttpErrorBody {
    code: string;
    message: string;
}

export interface HttpErrorResponse<Body extends HttpErrorBody = HttpErrorBody> {
    readonly status: number;
    readonly body: Body;
}

// Только response предназначен клиенту; cause и стек остаются для диагностики.
export class HttpError<Body extends HttpErrorBody = HttpErrorBody> extends Error {
    constructor(
        readonly response: HttpErrorResponse<Body>,
        options?: ErrorOptions,
    ) {
        super(response.body.message, options);

        if (
            !Number.isInteger(response.status) ||
            response.status < 400 ||
            response.status > 599
        ) {
            throw new RangeError("HTTP-статус ошибки должен быть целым числом от 400 до 599");
        }

        this.name = "HttpError";
    }
}
