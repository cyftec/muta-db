import type {
  DbSchema,
  DbState,
  TableRecordType,
  TableState,
  TablesRecordTypeMap,
  WhereClause,
  WhereOperator,
} from "../protocol";
import { toJsonObject, type JsonValue } from "../protocol/json";
import { DatabaseError } from "./errors";

function equal(left: JsonValue | undefined, right: JsonValue): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function matches(record: TableRecordType, where: WhereClause): boolean {
  return Object.entries(where).every(([field, operator]) => {
    const value = record[field];
    switch (operator.op) {
      case "eq":
        return equal(value, operator.value);
      case "neq":
        return !equal(value, operator.value);
      case "in":
        return operator.values.some((item) => equal(value, item));
      case "isNull":
        return value === null || value === undefined;
      case "isNotNull":
        return value !== null && value !== undefined;
      case "like":
        return (
          typeof value === "string" &&
          new RegExp(
            "^" +
              operator.pattern
                .replace(/[.*+?\\x24^()|[\\]\\\\]/g, "\\\\$&")
                .replace(/%/g, ".*")
                .replace(/_/g, ".") +
              "$",
            "i",
          ).test(value)
        );
      case "between":
        return (
          (typeof value === "number" || typeof value === "string") &&
          typeof value === typeof operator.min &&
          value >= operator.min &&
          value <= operator.max
        );
      case "gt":
        return (
          (typeof value === "number" || typeof value === "string") &&
          typeof value === typeof operator.value &&
          value > operator.value
        );
      case "gte":
        return (
          (typeof value === "number" || typeof value === "string") &&
          typeof value === typeof operator.value &&
          value >= operator.value
        );
      case "lt":
        return (
          (typeof value === "number" || typeof value === "string") &&
          typeof value === typeof operator.value &&
          value < operator.value
        );
      case "lte":
        return (
          (typeof value === "number" || typeof value === "string") &&
          typeof value === typeof operator.value &&
          value <= operator.value
        );
    }
  });
}

export function deriveTable(
  tableName: string,
  newRecord: TableRecordType,
  mutations: readonly StoredMutation[],
): TableState<TableRecordType> {
  const records: TableRecordType[] = [];
  for (const mutation of mutations) {
    if (mutation.type === "add-record")
      records.push(structuredClone(mutation.record));
    if (mutation.type === "update-record") {
      const index = records.findIndex(
        (record) => record.id === mutation.record.id,
      );
      if (index >= 0) records[index] = structuredClone(mutation.record);
    }
    if (mutation.type === "delete-record") {
      const index = records.findIndex(
        (record) => record.id === mutation.recordId,
      );
      if (index >= 0) records.splice(index, 1);
    }
  }
  return { tableName, newRecord: structuredClone(newRecord), records };
}

export async function loadDbState(
  storage: MutationStorage,
  schema: DbSchema,
): Promise<DbState<TablesRecordTypeMap>> {
  const state: DbState<TablesRecordTypeMap> = {};
  for (const [name, table] of Object.entries(schema.tables)) {
    const derived = deriveTable(
      name,
      table.newRecordValue,
      await storage.load(name),
    );
    state[name] = { newRecord: derived.newRecord, records: derived.records };
  }
  return state;
}

export async function executeTableRequest(
  storage: MutationStorage,
  schema: DbSchema,
  request: import("../protocol").TableRequest,
): Promise<TableState<TableRecordType>> {
  const schemaTable = schema.tables[request.tableName];
  if (!schemaTable)
    throw new DatabaseError(
      "UNKNOWN_TABLE",
      "Unknown table '" + request.tableName + "'",
    );
  const current = deriveTable(
    request.tableName,
    schemaTable.newRecordValue,
    await storage.load(request.tableName),
  );
  if (request.type === "get-table-state") return current;
  if (request.type === "add-record") {
    const id = Math.max(0, ...current.records.map((record) => record.id)) + 1;
    await storage.append(request.tableName, {
      type: "add-record",
      record: { ...toJsonObject(request.input), id } as TableRecordType,
    });
  } else {
    const selected = current.records.filter((record) =>
      matches(record, request.where),
    );
    const targets = request.singleRecord ? selected.slice(0, 1) : selected;
    for (const record of targets) {
      await storage.append(
        request.tableName,
        request.type === "update-record"
          ? {
              type: "update-record",
              record: {
                ...record,
                ...toJsonObject(request.input),
                id: record.id,
              } as TableRecordType,
            }
          : { type: "delete-record", recordId: record.id },
      );
    }
  }
  return deriveTable(
    request.tableName,
    schemaTable.newRecordValue,
    await storage.load(request.tableName),
  );
}
