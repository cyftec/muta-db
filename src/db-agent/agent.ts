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

class AgentTable<T extends TableRecordType> implements Table<T> {
  constructor(
    private readonly agent: DbAgent,
    private readonly tableName: string,
  ) {}
  get newRecord() {
    return this.snapshot.newRecord as import("../protocol").NewTableRecord<T>;
  }
  get list(): T[] {
    return this.snapshot.records as T[];
  }
  get(recordId: number): T {
    const record = this.list.find((item) => item.id === recordId);
    if (!record) throw new Error("Record not found");
    return record;
  }
  async add(record: import("../protocol").NewTableRecord<T>): Promise<T> {
    await this.agent.requestTable({
      type: "add-record",
      tableName: this.tableName,
      where: null,
      singleRecord: false,
      input: toJsonObject(record),
    });
    return this.list.at(-1)!;
  }
  async update(record: T): Promise<T> {
    await this.agent.requestTable({
      type: "update-record",
      tableName: this.tableName,
      where: { id: { target: "first-record", op: "eq", value: record.id } },
      singleRecord: true,
      input: toJsonObject(record),
    });
    return this.get(record.id);
  }
  async delete(recordId: number): Promise<void> {
    await this.agent.requestTable({
      type: "delete-record",
      tableName: this.tableName,
      where: { id: { target: "first-record", op: "eq", value: recordId } },
      singleRecord: true,
      input: null,
    });
  }
  where(
    clause: WhereInput<T>,
  ): WhereQueryApi<T> & { or(next: WhereInput<T>): Table<T>["where"] } {
    return new AgentWhere(
      this.agent,
      this.tableName,
      normalizeWhere(clause),
      () => this.where.bind(this),
    ) as WhereQueryApi<T> & { or(next: WhereInput<T>): Table<T>["where"] };
  }
  private get snapshot() {
    return this.agent.tableState(this.tableName);
  }
}

class AgentWhere<T extends TableRecordType> implements WhereQueryApi<T> {
  constructor(
    private readonly agent: DbAgent,
    private readonly tableName: string,
    private readonly where: WhereClause,
    readonly or: (next: WhereInput<T>) => Table<T>["where"],
  ) {}
  async updateFirst(partial: Partial<T>): Promise<T | undefined> {
    return this.update(partial, true).then((records) => records[0]);
  }
  async updateAll(partial: Partial<T>): Promise<T[]> {
    return this.update(partial, false);
  }
  async deleteFirst(): Promise<T | undefined> {
    return this.remove(true).then((records) => records[0]);
  }
  async deleteAll(): Promise<T[]> {
    return this.remove(false);
  }
  private selected(): T[] {
    return new AgentTable<T>(this.agent, this.tableName).list.filter((record) =>
      Object.entries(this.where).every(
        ([key, op]) =>
          op.op === "eq" &&
          JSON.stringify(record[key]) === JSON.stringify(op.value),
      ),
    );
  }
  private async update(
    partial: Partial<T>,
    singleRecord: boolean,
  ): Promise<T[]> {
    const before = this.selected();
    await this.agent.requestTable({
      type: "update-record",
      tableName: this.tableName,
      where: this.where,
      singleRecord,
      input: toJsonObject(partial),
    });
    return before.map((record) =>
      new AgentTable<T>(this.agent, this.tableName).get(record.id),
    );
  }
  private async remove(singleRecord: boolean): Promise<T[]> {
    const before = this.selected();
    await this.agent.requestTable({
      type: "delete-record",
      tableName: this.tableName,
      where: this.where,
      singleRecord,
      input: null,
    });
    return singleRecord ? before.slice(0, 1) : before;
  }
}

function normalizeWhere<T extends TableRecordType>(
  input: WhereInput<T>,
): WhereClause {
  const where: WhereClause = {};
  for (const [key, value] of Object.entries(input))
    where[key] =
      typeof value === "object" && value !== null && "op" in value
        ? (value as WhereClause[string])
        : {
            target: "every-record",
            op: "eq",
            value: value as import("../protocol").JsonValue,
          };
  return where;
}
