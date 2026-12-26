import { AppError } from './app-error.js';
/** Use as @Body(new ZodPipe(schema)). */
export class ZodPipe {
    schema;
    constructor(schema) {
        this.schema = schema;
    }
    transform(value) {
        const result = this.schema.safeParse(value);
        if (result.success)
            return result.data;
        const fields = {};
        for (const issue of result.error.issues)
            fields[issue.path.join('.') || '_'] ??= issue.message;
        throw new AppError('VALIDATION_FAILED', 422, 'Please check the highlighted fields.', fields);
    }
}
//# sourceMappingURL=zod.pipe.js.map