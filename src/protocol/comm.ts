import type { GenericError } from "../db-worker/errors.ts";
import type { JsonObject, JsonValue } from "./json.ts";

/** Values that support ordering: numbers and strings (including ISO date strings). */
export type ComparableValue = number | string;

export type WhereOperator =
  | { op: "eq"; value: JsonValue }
  | { op: "neq"; value: JsonValue }
  | { op: "gt"; value: ComparableValue }
  | { op: "gte"; value: ComparableValue }
  | { op: "lt"; value: ComparableValue }
  | { op: "lte"; value: ComparableValue }
  | { op: "between"; min: ComparableValue; max: ComparableValue }
  | { op: "in"; values: JsonValue[] }
  | { op: "like"; pattern: string }
  | { op: "isNull" }
  | { op: "isNotNull" };

export type WhereClause = Record<string, WhereOperator>;

export type WhereInput<T extends TableRecord> = {
  readonly [K in keyof T]?: WhereOperator | JsonValue;
};

export interface WhereQueryApi<TRecord extends TableRecord> {
  getFirst(): Promise<TRecord | undefined>;
  getAll(): Promise<TRecord[]>;
  updateFirst(partial: Partial<TRecord>): Promise<TRecord | undefined>;
  updateAll(partial: Partial<TRecord>): Promise<TRecord[]>;
  deleteFirst(): Promise<TRecord | undefined>;
  deleteAll(): Promise<TRecord[]>;
}

export type TableRecord = { id: number } & Record<string, JsonValue>;

export type TableSchema = Record<string, TableRecord>;

export interface TableApiLike<TRecord extends TableRecord> {
  all(): Promise<TRecord[]>;
  get(recordId: number): Promise<TRecord>;
  add(record: Omit<TRecord, "id"> & { id?: number }): Promise<TRecord>;
  update(record: TRecord): Promise<TRecord>;
  delete(recordId: number): Promise<void>;
  where(clause: WhereInput<TRecord>): WhereQueryApi<TRecord> & {
    or(clause: WhereInput<TRecord>): TableApiLike<TRecord>["where"];
  };
}

export type Database<T extends TableSchema> = {
  readonly [K in keyof T]: TableApiLike<T[K]>;
} & {
  get name(): string;
  get version(): number;
};

export type DbStateQuery = {
  dbName: string;
  tables: readonly string[];
  version: number;
};

export type MutationType = "db-upgrade" | "table-update";

export type TableMutationType =
  | "add-record"
  | "update-record"
  | "delete-record";

export type TableOperationType =
  | "get-table-state"
  | "get-record"
  | TableMutationType;

export type DbUpgradeMutation = {
  dbName: string;
  nextVersion: number;
  tableMutations: TableMutation[];
};

export type TableQuery =
  | {
      dbName: string;
      tableName: string;
      type: Extract<TableOperationType, "get-table-state">;
      where: null;
      singleRecord: false;
    }
  | {
      dbName: string;
      tableName: string;
      type: Extract<TableOperationType, "get-record">;
      where: WhereClause;
      singleRecord: boolean;
    };

export type TableMutation =
  | {
      dbName: string;
      tableName: string;
      type: Extract<TableMutationType, "add-record">;
      where: null;
      singleRecord: false;
      input: JsonObject;
    }
  | {
      dbName: string;
      tableName: string;
      type: Extract<TableMutationType, "update-record">;
      where: WhereClause;
      singleRecord: boolean;
      input: JsonObject;
    }
  | {
      dbName: string;
      tableName: string;
      type: Extract<TableMutationType, "delete-record">;
      where: WhereClause;
      singleRecord: boolean;
      input: JsonObject;
    };

export type DbOperation =
  | { type: "query"; subtype: "db-get"; request: DbStateQuery }
  | {
      type: "mutation";
      subtype: Extract<MutationType, "db-upgrade">;
      request: DbUpgradeMutation;
    }
  | { type: "query"; subtype: "table-get"; request: TableQuery }
  | {
      type: "mutation";
      subtype: Extract<MutationType, "table-update">;
      request: TableMutation;
    };

export interface DbOperationRequest {
  identity: "db-operation-request";
  id: number;
  operation: DbOperation;
}

export type DbOperationResponse = {
  identity: "db-operation-response";
  requestId: number;
} & (
  | { ok: true; dbState: Database<TableSchema> }
  | { ok: false; error: GenericError }
);
