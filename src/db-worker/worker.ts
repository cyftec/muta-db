/// <reference lib="webworker" />

import {
  acquireExclusiveLockFor,
  LOCKABLE_ENTITIES,
  tryPromise,
} from "./utils/index.ts";
import { DatabaseError, serializeError } from "./errors.ts";
import { OPFS } from "./opfs.ts";
import type { DbAgentRequest, DbWorkerResponse } from "../protocol/intercom.ts";
import { throwIfNot } from "./validations.ts";

const self = globalThis as unknown as DedicatedWorkerGlobalScope;
let queue = Promise.resolve();
let lastMutationTimestamp = 0;
type WorkerValue = Extract<DbWorkerResponse, { ok: true }>["response"];

/** Generates the timestamp used as a mutation filename in this worker realm. */
export async function generateUniqueTimestamp(): Promise<number> {
  let timestamp = Date.now();
  while (timestamp <= lastMutationTimestamp) {
    await new Promise<void>((resolve) => setTimeout(resolve, 1));
    timestamp = Date.now();
  }
  lastMutationTimestamp = timestamp;
  return timestamp;
}

async function executeDbOperation(
  request: DbAgentRequest,
  drive: OPFS,
): Promise<DbWorkerResponse> {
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
  const request = event.data as DbAgentRequest;
  throwIfNot.aValidDbRequest(request);
  const executeRequest = async () => {
    await acquireExclusiveLockFor(LOCKABLE_ENTITIES.EVENTS_DB);
    const response = await executeDbOperation(request, OPFS);
    self.postMessage(response);
  };
  queue = queue.then(executeRequest, executeRequest);
};

self.addEventListener("message", onRequest);
