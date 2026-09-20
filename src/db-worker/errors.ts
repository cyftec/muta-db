import { OpfsError } from "./opfs";

export interface GenericError {
  name: string;
  message: string;
  code?: string;
}

export class DatabaseError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "DatabaseError";
  }
}

export function serializeError(error: unknown): GenericError {
  if (error instanceof OpfsError || error instanceof DatabaseError) {
    return { name: error.name, message: error.message, code: error.code };
  }
  if (error instanceof Error)
    return { name: error.name, message: error.message };
  return { name: "Error", message: String(error) };
}
