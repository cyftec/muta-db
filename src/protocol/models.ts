import type { JsonPrimitive, JsonRuntimePrimitive, JsonValue } from "./json.ts";

/** Values that support ordering: numbers and strings (including ISO date strings). */
export type ComparableValue = number | string;
export type WhereOperationTarget = "first-record" | "every-record";

export type WhereOperator =
  | { target: WhereOperationTarget; op: "eq"; value: JsonValue }
  | { target: WhereOperationTarget; op: "neq"; value: JsonValue }
  | { target: WhereOperationTarget; op: "gt"; value: ComparableValue }
  | { target: WhereOperationTarget; op: "gte"; value: ComparableValue }
  | { target: WhereOperationTarget; op: "lt"; value: ComparableValue }
  | { target: WhereOperationTarget; op: "lte"; value: ComparableValue }
  | { target: WhereOperationTarget; op: "in"; values: JsonValue[] }
  | { target: WhereOperationTarget; op: "isNull" }
  | { target: WhereOperationTarget; op: "isNotNull" }
  | { target: WhereOperationTarget; op: "like"; pattern: string }
  | {
      target: WhereOperationTarget;
      op: "between";
      min: ComparableValue;
      max: ComparableValue;
    };

export type WhereClause = Record<string, WhereOperator>;

export type TableRecordType = { id: number } & Record<string, JsonValue>;
export type NewTableRecord<R extends TableRecordType> = Omit<R, "id"> & {
  id: 0;
};

export type TablesRecordTypeMap = { [tableName: string]: TableRecordType };

export type ColumnContraints = {
  nullable: boolean;
  maxSize: number | null;
  foreignTable: string | null;
  check: WhereOperator | null;
  autoIncrement: boolean;
  default: JsonPrimitive;
};

/**
 * transferrable and clonable object
 * - main thread to worker thread transfer
 */
export type TableSchema = {
  columns: {
    name: string;
    type: JsonRuntimePrimitive;
    constraints: ColumnContraints;
  }[];
  newRecordValue: NewTableRecord<TableRecordType>;
  lastAddedRecord: {
    id: number;
    timestamp: number;
  };
};

/**
 * transferrable and clonable object
 * - worker thread to main thread transfer
 */
export type TableState<R extends TableRecordType> = {
  tableName: string;
  newRecord: R;
  records: R[];
};

/**
 * transferrable and clonable object
 * - main thread to worker thread transfer
 * - agent prepares this schema based on user input
 * and sends it to the worker thread for different types
 * of requests like creating new db, validating existing dbs, etc.
 */
export type DbSchema = {
  name: string;
  version: number;
  tables: { [TableName: string]: TableSchema };
};

/**
 * transferrable and clonable object
 * - worker thread to main thread transfer
 * - worker prepares after every mutation done on the db.
 * The agent should recieve this db-state and update
 * the public consumable database api for the end user use.
 */
export type DbState<Map extends TablesRecordTypeMap> = {
  [TableName in keyof Map]: {
    newRecord: Map[TableName];
    records: Map[TableName][];
  };
};
