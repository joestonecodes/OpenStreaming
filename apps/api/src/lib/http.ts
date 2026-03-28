import { FastifyError } from "fastify";

export class AppError extends Error {
  statusCode: number;
  details?: unknown;

  constructor(message: string, statusCode = 400, details?: unknown) {
    super(message);
    this.name = "AppError";
    this.statusCode = statusCode;
    this.details = details;
  }
}

export function isFastifyError(error: unknown): error is FastifyError {
  return Boolean(error && typeof error === "object" && "statusCode" in error);
}
