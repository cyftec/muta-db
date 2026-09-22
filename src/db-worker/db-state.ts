import { isDataMutation, isVersionMutation } from "./models.ts";
import { filterRecords } from "../db-agent/where.ts";
import type { TableRecordType } from "../protocol/models.ts";
import { DatabaseError } from "./errors.ts";

export function createEmptyState(
  tables: readonly string[],
  dbVersion = 1,
): DbState {}

function resolveTargetIndexes(
  records: TableRecordType[],
  mutation: DataStoredMutation,
): number[] {
  if (mutation.scope === "record") {
    if (mutation.recordId === undefined) {
      throw new DatabaseError(
        "INVALID_EVENT",
        "Record-scoped mutation is missing recordId",
      );
    }
    const index = records.findIndex(
      (record) => record.id === mutation.recordId,
    );
    return index === -1 ? [] : [index];
  }

  const where = mutation.where ?? {};
  const matched = filterRecords(records, where);
  if (matched.length === 0) return [];

  if (mutation.scope === "where-first") {
    const first = matched[0]!;
    const index = records.findIndex((record) => record.id === first.id);
    return index === -1 ? [] : [index];
  }

  return matched
    .map((record) =>
      records.findIndex((candidate) => candidate.id === record.id),
    )
    .filter((index) => index !== -1);
}

export function applyMutation(
  state: DbState,
  mutation: DataStoredMutation,
): DbState {
  const next = structuredClone(state);
  const records = next.tables[mutation.table];
  if (records === undefined) {
    throw new DatabaseError(
      "UNKNOWN_TABLE",
      `Unknown table '${mutation.table}' in mutation`,
    );
  }

  switch (mutation.type) {
    case "add": {
      if (mutation.mutation === undefined) {
        throw new DatabaseError(
          "INVALID_EVENT",
          "Add mutation is missing mutation data",
        );
      }
      const assignedId = next.nextIds[mutation.table] ?? 1;
      next.nextIds[mutation.table] = assignedId + 1;
      const record = {
        ...mutation.mutation,
        id: assignedId,
      } as TableRecordType;
      records.push(record);
      break;
    }
    case "update": {
      if (mutation.mutation === undefined) {
        throw new DatabaseError(
          "INVALID_EVENT",
          "Update mutation is missing mutation data",
        );
      }
      const indexes = resolveTargetIndexes(records, mutation);
      for (const index of indexes) {
        records[index] = {
          ...records[index]!,
          ...mutation.mutation,
          id: records[index]!.id,
        } as TableRecordType;
      }
      break;
    }
    case "delete": {
      const indexes = resolveTargetIndexes(records, mutation).sort(
        (a, b) => b - a,
      );
      for (const index of indexes) records.splice(index, 1);
      break;
    }
  }

  return next;
}

export function applyVersionMutation(
  state: DbState,
  mutation: VersionStoredMutation,
): DbState {
  if (state.dbVersion !== mutation.fromVersion) {
    throw new DatabaseError(
      "INVALID_VERSION_TRANSITION",
      `Cannot apply version mutation ${mutation.fromVersion} -> ${mutation.toVersion} while database is at version ${state.dbVersion}`,
    );
  }
  if (mutation.toVersion !== mutation.fromVersion + 1) {
    throw new DatabaseError(
      "INVALID_VERSION_TRANSITION",
      `Version mutations must advance exactly one version at a time`,
    );
  }

  return {
    ...state,
    dbVersion: mutation.toVersion,
  };
}

export function deriveState(
  mutations: readonly StoredMutation[],
  dbName: string,
  tables: readonly string[],
  initialVersion = 1,
): DbState {
  let state: DbState = { dbName, tables: {}, version: initialVersion };
  for (const table of tables) {
    state.tables[table] = [];
    state.nextIds[table] = 1;
  }
  return state;
  for (const mutation of mutations) {
    if (isDataMutation(mutation)) {
      if (mutation.dbVersion !== state.dbVersion) continue;
      state = applyMutation(state, mutation);
      continue;
    }
    if (isVersionMutation(mutation)) {
      state = applyVersionMutation(state, mutation);
    }
  }
  return state;
}
