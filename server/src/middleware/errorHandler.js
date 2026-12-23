const MONGO_DUPLICATE_KEY = 11000;

const MULTER_MESSAGES = {
  LIMIT_UNEXPECTED_FILE: 'Only packageJson and packageLock file fields are accepted',
  LIMIT_FILE_COUNT: 'Upload at most two files',
  LIMIT_FIELD_COUNT: 'Text fields are not accepted; send only packageJson and packageLock files',
  LIMIT_PART_COUNT: 'Too many parts in the upload',
};

function mapMulterError(err) {
  if (err.code === 'LIMIT_FILE_SIZE') {
    return { status: 413, code: 'FILE_TOO_LARGE', message: 'Each file must be 5 MB or smaller' };
  }
  return {
    status: 400,
    code: 'INVALID_UPLOAD',
    message: MULTER_MESSAGES[err.code] ?? 'Invalid upload',
  };
}

function toHttpError(err) {
  if (err.name === 'AppError') {
    return { status: err.status, code: err.code, message: err.message };
  }

  if (err.name === 'MulterError') {
    return mapMulterError(err);
  }

  if (err.code === MONGO_DUPLICATE_KEY) {
    return {
      status: 409,
      code: 'CONFLICT',
      message: 'A record with these values already exists',
    };
  }

  if (err.name === 'CastError') {
    return { status: 400, code: 'VALIDATION_ERROR', message: `Invalid value for ${err.path}` };
  }

  if (err.expose && err.status >= 400 && err.status < 500) {
    return { status: err.status, code: 'BAD_REQUEST', message: err.message };
  }

  return { status: 500, code: 'INTERNAL_ERROR', message: 'Internal server error' };
}

export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  const { status, code, message } = toHttpError(err);

  if (status >= 500) {
    console.error(err);
  }

  res.status(status).json({ error: { code, message } });
}
