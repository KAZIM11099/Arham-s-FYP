function validate(schema, source = 'body') {
  return function validateRequest(req, res, next) {
    const result = schema.safeParse(req[source]);

    if (!result.success) {
      return next(result.error);
    }

    const validatedProperty = source === 'body'
      ? 'body'
      : `validated${source[0].toUpperCase()}${source.slice(1)}`;
    req[validatedProperty] = result.data;
    return next();
  };
}

module.exports = validate;
