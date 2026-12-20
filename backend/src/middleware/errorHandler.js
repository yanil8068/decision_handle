import { AppError } from "../utils/errors.js";

export function notFoundHandler(req, res) {
  res.status(404).json({
    error: {
      code: "ROUTE_NOT_FOUND",
      message: `Route not found: ${req.method} ${req.originalUrl}`,
      details: null,
    },
  });
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        details: err.details,
      },
    });
  }

  // Malformed JSON request body
  if (err?.type === "entity.parse.failed") {
    return res.status(400).json({
      error: {
        code: "INVALID_JSON",
        message: "Request body contains invalid JSON",
        details: null,
      },
    });
  }

  // Prisma database connectivity / pool errors
  const dbUnavailableCodes = new Set(["P1001", "P1002", "P1008", "P1017", "P2024"]);
  if (
    err?.name === "PrismaClientInitializationError" ||
    dbUnavailableCodes.has(err?.code)
  ) {
    console.error("Database unavailable:", err.code || err.name, err.message);
    return res.status(503).json({
      error: {
        code: "DATABASE_UNAVAILABLE",
        message: "Database is temporarily unavailable. Please try again shortly.",
        details: null,
      },
    });
  }

  // Prisma known constraint / record errors
  if (err?.code === "P2002") {
    return res.status(409).json({
      error: {
        code: "CONFLICT",
        message: "A record with the same unique identifier already exists",
        details: err.meta?.target ?? null,
      },
    });
  }

  if (err?.code === "P2025") {
    return res.status(404).json({
      error: {
        code: "NOT_FOUND",
        message: "Requested record was not found",
        details: null,
      },
    });
  }

  console.error("Unhandled error:", err);
  res.status(500).json({
    error: {
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected error occurred",
      details: null,
    },
  });
}
