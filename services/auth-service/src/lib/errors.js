class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

const badRequest = (msg, details) => new HttpError(400, msg, details);
const unauthorized = (msg = 'Unauthorized', details) => new HttpError(401, msg, details);
const forbidden = (msg = 'Forbidden', details) => new HttpError(403, msg, details);
const notFound = (msg = 'Not found', details) => new HttpError(404, msg, details);
const conflict = (msg, details) => new HttpError(409, msg, details);
const tooManyRequests = (msg, details) => new HttpError(429, msg, details);

function notFoundHandler(req, res) {
  res.status(404).json({ error: { message: `Route ${req.method} ${req.originalUrl} not found` } });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({
    error: {
      message: status >= 500 ? 'Internal server error' : err.message,
      ...(err.details && { details: err.details }),
    },
  });
}

module.exports = {
  HttpError,
  badRequest,
  unauthorized,
  forbidden,
  notFound,
  conflict,
  tooManyRequests,
  notFoundHandler,
  errorHandler,
};
