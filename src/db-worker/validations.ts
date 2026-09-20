import type { DbOperationRequest } from "../protocol";
import { DatabaseError } from "./errors";

export const validDbRequest = (request: any): DbOperationRequest => {
  if (
    typeof request !== "object" ||
    request === null ||
    (request as Partial<DbOperationRequest>).identity !== "db-operation-request"
  ) {
    throw new DatabaseError(
      "INVALID_REQUEST",
      "Invalid events-db request received from the main thread.",
    );
  }
  return request as DbOperationRequest;
};
