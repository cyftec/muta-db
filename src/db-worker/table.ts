import { openWorkerDatabase } from "../db-agent.ts";
import type {
  Database,
  DbOperation,
  DbOperationResponse,
  TableOperationType,
  TableRecord,
  TableSchema,
  WhereInput,
  WhereQueryApi,
} from "../protocol/index.ts";
import { toJsonObject, type JsonObject } from "../protocol/json.ts";
import { tryPromise } from "../utils/try-promise.ts";
import { filterRecords } from "./where.ts";
import { deriveState } from "./db-state.ts";
import { DatabaseError } from "./errors.ts";
import type { OPFS } from "./opfs.ts";
import { MutationStorage } from "./storage.ts";

function createMutationId(): string {
  return crypto.randomUUID();
}

function assertSavedRecordId(id: number, action: string): void {
  if (!Number.isInteger(id) || id <= 0) {
    throw new DatabaseError(
      "INVALID_RECORD_ID",
      `${action} requires a saved record with a non-zero id`,
    );
  }
}

function assertUnsavedRecordId(id: number | undefined, action: string): void {
  if (id !== undefined && id !== 0) {
    throw new DatabaseError(
      "INVALID_RECORD_ID",
      `${action} requires an unsaved record with id 0`,
    );
  }
}

async function syncContextFromStorage(context: DatabaseContext): Promise<void> {
  context.events = await context.storage.load();
  context.state = deriveState(loaded, context.tables, context.initialVersion);
  context.nextSequence = context.events.reduce(
    (max, event) => Math.max(max, event.sequence),
    0,
  );
}

export class WhereQuery<
  TRecord extends TableRecord,
> implements WhereQueryApi<TRecord> {
  constructor(
    private readonly context: DatabaseContext,
    private readonly tableName: string,
    private readonly where: WhereClause,
  ) {}

  private get records(): TableRecord[] {
    return this.context.state.tables[this.tableName] ?? [];
  }

  async getFirst(): Promise<TRecord | undefined> {
    return filterRecords(this.records, this.where)[0] as TRecord | undefined;
  }

  async getAll(): Promise<TRecord[]> {
    return filterRecords(this.records, this.where) as TRecord[];
  }

  async updateFirst(partial: Partial<TRecord>): Promise<TRecord | undefined> {
    const current = await this.getFirst();
    if (current === undefined) return undefined;
    await appendDataMutation(this.context, {
      table: this.tableName,
      type: "update",
      scope: "where-first",
      where: this.where,
      mutation: toJsonObject(partial),
    });
    return (await this.getFirst()) ?? undefined;
  }

  async updateAll(partial: Partial<TRecord>): Promise<TRecord[]> {
    const matched = await this.getAll();
    if (matched.length === 0) return [];
    await appendDataMutation(this.context, {
      table: this.tableName,
      type: "update",
      scope: "where-all",
      where: this.where,
      mutation: toJsonObject(partial),
    });
    return filterRecords(this.records, this.where) as TRecord[];
  }

  async deleteFirst(): Promise<TRecord | undefined> {
    const current = await this.getFirst();
    if (current === undefined) return undefined;
    await appendDataMutation(this.context, {
      table: this.tableName,
      type: "delete",
      scope: "where-first",
      where: this.where,
    });
    return current;
  }

  async deleteAll(): Promise<TRecord[]> {
    const matched = await this.getAll();
    if (matched.length === 0) return [];
    await appendDataMutation(this.context, {
      table: this.tableName,
      type: "delete",
      scope: "where-all",
      where: this.where,
    });
    return matched;
  }
}

export class TableApi<
  TRecord extends TableRecord,
> implements TableApiLike<TRecord> {
  constructor(
    private readonly context: DatabaseContext,
    private readonly tableName: string,
  ) {}

  private get records(): TRecord[] {
    return (this.context.state.tables[this.tableName] ?? []) as TRecord[];
  }

  async get(): Promise<TRecord[]> {
    return [...this.records];
  }

  async add(record: Omit<TRecord, "id"> & { id?: number }): Promise<TRecord> {
    assertUnsavedRecordId(record.id, "add");
    const payload = toJsonObject(record);
    delete payload.id;
    await appendDataMutation(this.context, {
      table: this.tableName,
      type: "add",
      scope: "record",
      mutation: payload,
    });
    const saved = this.records.at(-1);
    if (saved === undefined) {
      throw new DatabaseError(
        "ADD_FAILED",
        `Failed to add record to '${this.tableName}'`,
      );
    }
    return saved;
  }

  async update(record: TRecord): Promise<TRecord> {
    assertSavedRecordId(record.id, "update");
    const existing = this.records.find((item) => item.id === record.id);
    if (existing === undefined) {
      throw new DatabaseError(
        "RECORD_NOT_FOUND",
        `Record with id ${record.id} was not found in '${this.tableName}'`,
      );
    }
    await appendDataMutation(this.context, {
      table: this.tableName,
      type: "update",
      scope: "record",
      recordId: record.id,
      mutation: toJsonObject(record),
    });
    return this.records.find((item) => item.id === record.id)!;
  }

  async delete(recordId: number): Promise<void> {
    assertSavedRecordId(recordId, "delete");
    const existing = this.records.find((item) => item.id === recordId);
    if (existing === undefined) {
      throw new DatabaseError(
        "RECORD_NOT_FOUND",
        `Record with id ${recordId} was not found in '${this.tableName}'`,
      );
    }
    await appendDataMutation(this.context, {
      table: this.tableName,
      type: "delete",
      scope: "record",
      recordId,
    });
  }

  where(clause: WhereInput<TRecord>): WhereQuery<TRecord> {
    return new WhereQuery(this.context, this.tableName, clause);
  }
}

export function createTableApis<T extends TableSchema>(
  context: DatabaseContext,
  tables: readonly (keyof T & string)[],
): { [K in keyof T]: TableApi<T[K]> } {
  const apis = {} as { [K in keyof T]: TableApi<T[K]> };
  for (const table of tables) {
    apis[table as keyof T] = new TableApi(context, table);
  }
  return apis;
}

function databaseTable(db: Database, tableName: string): TableApi<TableRecord> {
  const api = db.apis[tableName];
  if (api === undefined) {
    throw new DatabaseError(
      "UNKNOWN_TABLE",
      `Table '${tableName}' is not registered`,
    );
  }
  return api;
}

export function databaseSnapshot(db: Database): DbCacheSnapshot {
  return {
    events: [...db.context.events],
    state: structuredClone(db.context.state),
  };
}

export async function openDatabase(options: {
  name: string;
  tables: readonly string[];
  drive: OPFS;
  initialVersion?: number;
}): Promise<Database> {
  const initialVersion = options.initialVersion ?? 1;
  const storage = new MutationStorage(options.drive, options.name);
  const events = await storage.load();
  const maxSequence = events.reduce(
    (max, event) => Math.max(max, event.sequence),
    0,
  );
  const context = {
    name: options.name,
    tables: options.tables,
    storage,
    initialVersion,
    events,
    state: deriveState(events, options.tables, initialVersion),
    nextSequence: maxSequence,
  };

  return {
    context,
    tables: options.tables,
    apis: createTableApis(context, options.tables) as Record<
      string,
      TableApi<TableRecord>
    >,
  };
}

export function createLocalDatabase<T extends TableSchema>(
  db: Database,
  tables: readonly (keyof T & string)[],
): Database<T> {
  const tableApis = {} as { [K in keyof T]: TableApi<T[K]> };
  for (const table of tables) {
    tableApis[table] = db.apis[table] as TableApi<T[typeof table]>;
  }

  return {
    ...tableApis,
    getMutations: () => db.context.events,
    getState: () => db.context.state,
    getDbVersion: () => db.context.state.dbVersion,
    pushVersionUpdate: (
      migration: JsonObject,
      toVersion?: number,
      eventSourceMetadata?: unknown,
    ) =>
      appendVersionMutation(
        db.context,
        migration,
        toVersion,
        eventSourceMetadata,
      ),
  };
}

async function runTableOperation(
  db: Database,
  operation: TableOperationType,
): Promise<DbOperationResult> {
  switch (operation) {
    case "get-record":
      return { value: await databaseTable(db, operation.table).get() };
    case "add-record":
      return {
        value: await databaseTable(db, operation.table).add(operation.record),
        snapshot: databaseSnapshot(db),
      };
    case "update-record":
      return {
        value: await databaseTable(db, operation.table).update(
          operation.record,
        ),
        snapshot: databaseSnapshot(db),
      };
    case "delete-record":
      await databaseTable(db, operation.table).delete(operation.recordId);
      return { value: undefined, snapshot: databaseSnapshot(db) };
    case "where-get-first": {
      const query = new WhereQuery(
        db.context,
        operation.table,
        operation.where,
      );
      return { value: await query.getFirst() };
    }
    case "where-get-all": {
      const query = new WhereQuery(
        db.context,
        operation.table,
        operation.where,
      );
      return { value: await query.getAll() };
    }
    case "where-update-first": {
      const query = new WhereQuery(
        db.context,
        operation.table,
        operation.where,
      );
      return {
        value: await query.updateFirst(operation.mutation),
        snapshot: databaseSnapshot(db),
      };
    }
    case "where-update-all": {
      const query = new WhereQuery(
        db.context,
        operation.table,
        operation.where,
      );
      return {
        value: await query.updateAll(operation.mutation),
        snapshot: databaseSnapshot(db),
      };
    }
    case "where-delete-first": {
      const query = new WhereQuery(
        db.context,
        operation.table,
        operation.where,
      );
      return {
        value: await query.deleteFirst(),
        snapshot: databaseSnapshot(db),
      };
    }
    case "where-delete-all": {
      const query = new WhereQuery(
        db.context,
        operation.table,
        operation.where,
      );
      return {
        value: await query.deleteAll(),
        snapshot: databaseSnapshot(db),
      };
    }
    case "push-version-update":
      return {
        value: await appendVersionMutation(
          db.context,
          operation.migration,
          operation.toVersion,
          operation.eventSourceMetadata,
        ),
        snapshot: databaseSnapshot(db),
      };
    default: {
      const unknownType = (operation as { type?: string }).type ?? "unknown";
      throw new DatabaseError(
        "UNKNOWN_DB_OPERATION",
        `Unknown database operation: ${unknownType}`,
      );
    }
  }
}

export async function executeDbOperation(
  operation: DbOperation,
  drive: OPFS,
): Promise<DbOperationResponse> {
  if (operation.subtype === "db-state") {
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
    operation,
  );
  const response: DbOperationResponse = {
    identity: "db-operation-response",
    requestId: request.id,
    ...(outcome?.ok === true
      ? { ok: true, dbState: outcome.dbState }
      : { ok: false, error: serializeError(error) }),
  };
  return response;
}

export async function createDatabase<T extends TableSchema>(
  config: CreateDatabaseConfig<T>,
): Promise<Database<T>> {
  if (config.useWorker === true) {
    if (config.reconciler !== undefined) {
      throw new DatabaseError(
        "INVALID_CONFIG",
        "Custom reconcilers are not supported when useWorker is true",
      );
    }
    if (config.drive !== undefined) {
      throw new DatabaseError(
        "INVALID_CONFIG",
        "Custom drives are not supported when useWorker is true. The worker uses OPFS directly.",
      );
    }
    return openWorkerDatabase<T>({
      name: config.name,
      tables: config.tables,
      initialVersion: config.initialVersion,
    });
  }

  const db = await openDatabase({
    name: config.name,
    tables: config.tables,
    drive: config.drive,
    initialVersion: config.initialVersion ?? 1,
  });
  return createLocalDatabase(db, config.tables);
}
