/** An expected failure. Its message is shown to the user. */
export class AppError extends Error {
    code;
    status;
    fields;
    retryAfterSeconds;
    constructor(code, status, message, fields, retryAfterSeconds) {
        super(message);
        this.code = code;
        this.status = status;
        this.fields = fields;
        this.retryAfterSeconds = retryAfterSeconds;
    }
}
//# sourceMappingURL=app-error.js.map