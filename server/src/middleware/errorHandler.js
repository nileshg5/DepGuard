export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  const status = err.status ?? err.statusCode ?? 500;
  const isServerError = status >= 500;

  if (isServerError) {
    console.error(err);
  }

  res.status(status).json({
    error: {
      code: isServerError ? 'INTERNAL_ERROR' : (err.code ?? 'BAD_REQUEST'),
      message: isServerError ? 'Internal server error' : err.message,
    },
  });
}
