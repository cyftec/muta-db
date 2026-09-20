import type {
  Database,
  DbOperation,
  DbOperationResponse,
  JsonObject,
  TableApiLike,
  TableRecord,
  TableSchema,
  WhereClause,
  WhereInput,
  WhereQueryApi,
} from "./protocol";

interface PendingClientRequest {
  resolve(value: unknown): void;
  reject(reason: unknown): void;
}

type RequestFn = <T>(operation: DbOperation) => Promise<T>;

export class DbAgent {
  private _worker: Worker | undefined;
  private readonly pendingRequests = new Map<number, PendingClientRequest>();
  private nextRequestId = 1;

  private get worker(): Worker {
    if (!this._worker) this._worker = new Worker("../db-worker/worker.ts");
    return this._worker;
  }

  constructor() {
    this.worker.addEventListener("message", this.onWorkerResponse);
    this.worker.addEventListener("error", this.onWorkerError);
  }

  async initialize(options: {
    name: string;
    tables: readonly string[];
    initialVersion: number;
  }): Promise<void> {
    await this.requestWorker({
      type: "init",
      name: options.name,
      tables: options.tables,
      initialVersion: options.initialVersion,
      reconciler: "defaultLww",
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

function remoteWhereQuery<TRecord extends TableRecord>(
  request: RequestFn,
  table: string,
  where: WhereClause,
): WhereQueryApi<TRecord> {
  return {
    getFirst: () =>
      request<TRecord | undefined>({
        type: "where-get-first",
        table,
        where,
      }),
    getAll: () =>
      request<TRecord[]>({
        type: "where-get-all",
        table,
        where,
      }),
    updateFirst: (partial) =>
      request<TRecord | undefined>({
        type: "where-update-first",
        table,
        where,
        mutation: partial as JsonObject,
      }),
    updateAll: (partial) =>
      request<TRecord[]>({
        type: "where-update-all",
        table,
        where,
        mutation: partial as JsonObject,
      }),
    deleteFirst: () =>
      request<TRecord | undefined>({
        type: "where-delete-first",
        table,
        where,
      }),
    deleteAll: () =>
      request<TRecord[]>({
        type: "where-delete-all",
        table,
        where,
      }),
  };
}

function remoteTableApi<TRecord extends TableRecord>(
  dbName: string,
  tableName: string,
  request: RequestFn,
): TableApiLike<TRecord> {
  return {
    all: () =>
      request<TRecord[]>({
        type: "query",
        subtype: "table-get",
        request: {
          dbName,
          tableName,
          type: "get-table-state",
          where: null,
          singleRecord: false,
        },
      }),
    add: (record) =>
      request<TRecord>({
        type: "table-add",
        table,
        record: record as JsonObject,
      }),
    update: (record) =>
      request<TRecord>({
        type: "table-update",
        table,
        record,
      }),
    delete: (recordId) =>
      request<void>({
        type: "table-delete",
        table,
        recordId,
      }),
    where: (clause: WhereInput<TRecord>) =>
      remoteWhereQuery(request, table, clause as WhereClause),
  };
}

export async function openWorkerDatabase<T extends TableSchema>(options: {
  name: string;
  tables: readonly (keyof T & string)[];
  initialVersion?: number;
}): Promise<Database<T>> {
  const agent = new DbAgent();
  await agent.initialize({
    name: options.name,
    tables: options.tables,
    initialVersion: options.initialVersion ?? 1,
  });
  const request = agent.requestWorker.bind(agent) as RequestFn;
  const tableApis = {} as { [K in keyof T]: TableApiLike<T[K]> };
  for (const table of options.tables) {
    tableApis[table as keyof T] = remoteTableApi(request, table);
  }

  return {
    name: "dkjabhaslkdhlkshjdlkjkjsklj",
    version: -Infinity,
    ...tableApis,
  };
}
