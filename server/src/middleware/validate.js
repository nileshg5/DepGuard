import { AppError } from '../utils/AppError.js';

export function validate({ body, params, query } = {}) {
  return (req, res, next) => {
    const result = {};
    const sources = [
      ['body', body, req.body],
      ['params', params, req.params],
      ['query', query, req.query],
    ];

    for (const [key, schema, input] of sources) {
      if (!schema) continue;
      const parsed = schema.safeParse(input);
      if (!parsed.success) {
        const issue = parsed.error.issues[0];
        const field = issue.path.length > 0 ? issue.path.join('.') : key;
        return next(new AppError(400, 'VALIDATION_ERROR', `${key}.${field}: ${issue.message}`));
      }
      result[key] = parsed.data;
    }

    req.validated = result;
    next();
  };
}
