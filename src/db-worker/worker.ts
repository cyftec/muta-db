/// <reference lib="webworker" />

import { acquireExclusiveLockFor, LOCKABLE_ENTITIES } from "../utils/index.ts";

import type { DbOperationRequest } from "../protocol/index.ts";
import { executeDbOperation } from "./table.ts";
import { validDbRequest } from "./validations.ts";
import { OPFS } from "./opfs.ts";

const worker = globalThis as unknown as DedicatedWorkerGlobalScope;
let queue = Promise.resolve();

async function processRequest(request: DbOperationRequest): Promise<void> {
  await acquireExclusiveLockFor(LOCKABLE_ENTITIES.EVENTS_DB);
  const response = await executeDbOperation(request.operation, OPFS);
  worker.postMessage(response);
}

const onRequest = (event: MessageEvent<unknown>) => {
  const request = validDbRequest(event.data);
  const executeRequest = () => processRequest(request as DbOperationRequest);
  queue = queue.then(executeRequest, executeRequest);
};

worker.addEventListener("message", onRequest);
