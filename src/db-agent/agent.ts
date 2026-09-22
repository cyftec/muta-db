import type { DbOperation, DbOperationResponse } from "../protocol";

export class DbAgent {
  private _worker: Worker | undefined;

  private get worker(): Worker {
    if (!this._worker) this._worker = new Worker("../db-worker/worker.ts");
    return this._worker;
  }

  constructor() {
    this.worker.addEventListener("message", this.onWorkerResponse);
    this.worker.addEventListener("error", this.onWorkerError);
  }

  async initialize(options: {
    dbName: string;
    tables: readonly string[];
    initialVersion: number;
  }): Promise<void> {
    await this.requestWorker({
      dbName: options.name,
      version: options.name,
      type: "query",
      tables: options.tables,
      initialVersion: options.initialVersion,
    });
  }

  requestWorker<T>(operation: DbOperation): Promise<T> {
    const requestId = this.nextRequestId++;
    const message: DbRequest = {
      identity: "events-db-request",
      id: requestId,
      operation,
    };
    return new Promise<T>((resolve, reject) => {
      this.pendingRequests.set(requestId, {
        resolve: resolve as (value: unknown) => void,
        reject,
      });

      try {
        this.worker.postMessage(message);
      } catch (error) {
        this.pendingRequests.delete(requestId);
        reject(error);
      }
    });
  }

  private readonly onWorkerResponse = (event: MessageEvent): void => {
    const response = event.data as Partial<DbOperationResponse>;
    if (
      response?.identity !== "events-db-operation-response" ||
      typeof response.requestId !== "number"
    ) {
      return;
    }

    const pending = this.pendingRequests.get(response.requestId);
    if (pending === undefined) return;

    this.pendingRequests.delete(response.requestId);

    if (response.ok === true) {
      this.applySnapshot(response.snapshot);
      pending.resolve(response.value);
      return;
    }
  };

  private readonly onWorkerError = (event: ErrorEvent): void => {
    const error =
      event.error instanceof Error
        ? event.error
        : new Error(event.message || "Mutations DB worker failed");
    for (const pending of this.pendingRequests.values()) pending.reject(error);
    this.pendingRequests.clear();
  };
}
