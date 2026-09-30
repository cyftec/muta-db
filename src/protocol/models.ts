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

export type TableColumnSchema = {
  name: string;
  data: JsonRuntimePrimitive;
  nullable: boolean;
  maxSize: number | null;
  foreignTable: string | null;
  checks: WhereOperator[];
  autoIncrement: boolean;
  default: JsonPrimitive;
};

export type TableSchema = {
  name: string;
  columns: TableColumnSchema[];
  newRecordValue: NewTableRecord<TableRecordType>;
  lastAddedRecord: {
    id: number;
    timestamp: number;
  };
};

export type DbSchema = {
  name: string;
  version: number;
  tables: TableSchema[];
};

export type TableState<R extends TableRecordType> = {
  dbName: string;
  dbVersion: number;
  tableName: string;
  newRecord: R;
  records: R[];
};

export type DbState<Map extends TablesRecordTypeMap> = {
  name: string;
  version: number;
} & {
  [TableName in keyof Map]: {
    newRecord: Map[TableName];
    records: Map[TableName][];
  };
};
