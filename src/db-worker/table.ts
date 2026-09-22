import { openWorkerDatabase } from "../db-agent/index.ts";
import type {
  ComparableValue,
  Database,
  DbOperation,
  DbOperationResponse,
  JsonValue,
  TableOperationType,
  TableRecordType,
  TableSchema,
  WhereClause,
  WhereOperator,
} from "../protocol/index.ts";
import { toJsonObject, type JsonObject } from "../protocol/json.ts";
import { tryPromise } from "../utils/try-promise.ts";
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

export class WhereQuery<TRecord extends TableRecordType> {
  constructor(
    private readonly context: DatabaseContext,
    private readonly tableName: string,
    private readonly where: WhereClause,
  ) {}

  private get records(): TableRecordType[] {
    return this.context.state.tables[this.tableName] ?? [];
  }

  private escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  private likePatternToRegExp(pattern: string): RegExp {
    const escaped = this.escapeRegExp(pattern)
      .replace(/%/g, ".*")
      .replace(/_/g, ".");
    return new RegExp(`^${escaped}$`, "i");
  }

  private compareComparable(
    fieldValue: JsonValue | undefined,
    bound: ComparableValue,
  ): number | null {
    if (typeof fieldValue === "number" && typeof bound === "number") {
      if (fieldValue === bound) return 0;
      return fieldValue > bound ? 1 : -1;
    }
    if (typeof fieldValue === "string" && typeof bound === "string") {
      if (fieldValue === bound) return 0;
      return fieldValue > bound ? 1 : -1;
    }
    return null;
  }

  private isWithinBounds(
    fieldValue: JsonValue | undefined,
    min: ComparableValue,
    max: ComparableValue,
  ): boolean {
    const lower = this.compareComparable(fieldValue, min);
    const upper = this.compareComparable(fieldValue, max);
    if (lower === null || upper === null) return false;
    return lower >= 0 && upper <= 0;
  }

  private matchOperator(
    fieldValue: JsonValue | undefined,
    operator: WhereOperator,
  ): boolean {
    switch (operator.op) {
      case "eq":
        return fieldValue === operator.value;
      case "neq":
        return fieldValue !== operator.value;
      case "gt": {
        const compared = this.compareComparable(fieldValue, operator.value);
        return compared !== null && compared > 0;
      }
      case "gte": {
        const compared = this.compareComparable(fieldValue, operator.value);
        return compared !== null && compared >= 0;
      }
      case "lt": {
        const compared = this.compareComparable(fieldValue, operator.value);
        return compared !== null && compared < 0;
      }
      case "lte": {
        const compared = this.compareComparable(fieldValue, operator.value);
        return compared !== null && compared <= 0;
      }
      case "between":
        return this.isWithinBounds(fieldValue, operator.min, operator.max);
      case "in":
        return operator.values.some((value) => value === fieldValue);
      case "like":
        return (
          typeof fieldValue === "string" &&
          this.likePatternToRegExp(operator.pattern).test(fieldValue)
        );
      case "isNull":
        return fieldValue === null || fieldValue === undefined;
      case "isNotNull":
        return fieldValue !== null && fieldValue !== undefined;
    }
  }

  private filterRecords(
    records: readonly TableRecordType[],
    where: WhereClause,
  ): TableRecordType[] {
    return records.filter((record) => {
      for (const [field, operator] of Object.entries(where)) {
        if (!this.matchOperator(record[field], operator)) return false;
      }
      return true;
    });
  }

  async getFirst(): Promise<TRecord | undefined> {
    return this.filterRecords(this.records, this.where)[0] as
      | TRecord
      | undefined;
  }

  async getAll(): Promise<TRecord[]> {
    return this.filterRecords(this.records, this.where) as TRecord[];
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

export class DbTable<
  TRecord extends TableRecordType,
> implements Table<TRecord> {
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
): { [K in keyof T]: DbTable<T[K]> } {
  const apis = {} as { [K in keyof T]: DbTable<T[K]> };
  for (const table of tables) {
    apis[table as keyof T] = new DbTable(context, table);
  }
  return apis;
}

export function tableSnapshot(tableName: string) {
  // when a table is mutated this method should immediately follow
  // that mutation and return an updated snapshot of the table to the agent
  return {};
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
      DbTable<TableRecordType>
    >,
  };
}

export async function runTableOperation(
  db: Database,
  operation: TableOperationType,
): Promise<DbOperationResult> {
  switch (operation) {
    case "get-record":
      return { value: await databaseTable(db, operation.table).get() };
    case "add-record":
      return {
        value: await databaseTable(db, operation.table).add(operation.record),
        snapshot: tableSnapshot(db),
      };
    case "update-record":
      return {
        value: await databaseTable(db, operation.table).update(
          operation.record,
        ),
        snapshot: tableSnapshot(db),
      };
    case "delete-record":
      await databaseTable(db, operation.table).delete(operation.recordId);
      return { value: undefined, snapshot: tableSnapshot(db) };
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
        snapshot: tableSnapshot(db),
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
        snapshot: tableSnapshot(db),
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
        snapshot: tableSnapshot(db),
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
        snapshot: tableSnapshot(db),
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
        snapshot: tableSnapshot(db),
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
