/// <reference lib="webworker" />

import type {
  DbOperation,
  DbOperationRequest,
  DbOperationResponse,
  TableOperationType,
} from "../protocol/models.ts";
import {
  acquireExclusiveLockFor,
  LOCKABLE_ENTITIES,
  tryPromise,
} from "../utils/index.ts";
import { serializeError } from "./errors.ts";
import { OPFS } from "./opfs.ts";
import { runTableOperation } from "./table.ts";
import { validDbRequest } from "./validations.ts";

const self = globalThis as unknown as DedicatedWorkerGlobalScope;
let queue = Promise.resolve();

async function executeDbOperation(
  request: DbOperationRequest,
  drive: OPFS,
): Promise<DbOperationResponse> {
  const operation = request.operation;

  if (operation.subtype === "db-get") {
    const opened = await openDatabase({
      name: operation.name,
      tables: operation.tables,
      drive,
      initialVersion: operation.initialVersion,
    });
    return {
      database: opened,
      result: { value: undefined, snapshot: databaseSnapshot(opened) },
    };
  }

  if (operation.subtype === "table-get") {
    const opened = await openDatabase({
      name: operation.name,
      tables: operation.tables,
      drive,
      initialVersion: operation.initialVersion,
    });
    return {
      database: opened,
      result: { value: undefined, snapshot: databaseSnapshot(opened) },
    };
  }

  if (operation.subtype === "db-upgrade") {
    const opened = await openDatabase({
      name: operation.name,
      tables: operation.tables,
      drive,
      initialVersion: operation.initialVersion,
    });
    return {
      database: opened,
      result: { value: undefined, snapshot: databaseSnapshot(opened) },
    };
  }

  if (database === undefined) {
    throw new DatabaseError(
      "WORKER_NOT_INITIALIZED",
      "Database worker received an operation before init",
    );
  }

  const [result, error] = await tryPromise(
    runTableOperation,
    database,
    operation as TableOperationType,
  );
  const response: DbOperationResponse = {
    identity: "db-operation-response",
    requestId: request.id,
    ...(result?.ok === true
      ? { ok: true, dbState: result.dbState }
      : { ok: false, error: serializeError(error) }),
  };
  return response;
}

const onRequest = (event: MessageEvent<unknown>) => {
  const request = validDbRequest(event.data);
  const executeRequest = async () => {
    await acquireExclusiveLockFor(LOCKABLE_ENTITIES.EVENTS_DB);
    const response = await executeDbOperation(request, OPFS);
    self.postMessage(response);
  };
  queue = queue.then(executeRequest, executeRequest);
};

self.addEventListener("message", onRequest);
