import type { GenericError } from "../db-worker/errors.ts";
import type { JsonObject } from "./json.ts";
import type {
  DbSchema,
  DbState,
  TableRecordType,
  TableSchema,
  TablesRecordTypeMap,
  TableState,
  WhereClause,
} from "./models.ts";

export type DbQueryRequest = {
  type: "get-db-state";
};
export type DbMutationRequest =
  | { type: "create-db"; schema: DbSchema }
  | { type: "drop-db"; schema: null }
  | { type: "create-table"; tableName: string; schema: TableSchema }
  | { type: "alter-table"; tableName: string; schema: TableSchema }
  | { type: "drop-table"; tableName: string; schema: null };
export type DbRequest = DbQueryRequest | DbMutationRequest;
export type DbRequestType = DbRequest["type"];

export type TableQueryRequest = {
  type: "get-table-state";
  tableName: string;
  where: null;
  singleRecord: null;
  input: null;
};
export type TableMutationRequest =
  | {
      type: "add-record";
      tableName: string;
      where: null;
      singleRecord: false;
      input: JsonObject;
    }
  | {
      type: "update-record";
      tableName: string;
      where: WhereClause;
      singleRecord: boolean;
      input: JsonObject;
    }
  | {
      type: "delete-record";
      tableName: string;
      where: WhereClause;
      singleRecord: boolean;
      input: null;
    };
export type TableRequest = TableQueryRequest | TableMutationRequest;
export type TableRequestType = TableRequest["type"];

/**
 * required to batch multiple requests in one batch,
 * changes should be reverted in case all requests
 * in the batch are not committed
 */
export type DbRequestsBatch = {
  id: string;
  index: number; // 1 to N
  batchSize: number; // N, must always be greater than 1
};
export type DbAgentRequest = {
  identity: "db-agent-request";
  id: number;
  dbName: string;
  dbVersion: number;
  batch: DbRequestsBatch | null;
  request: DbRequest | TableRequest;
};

export type DbWorkerResponse = {
  identity: "db-worker-response";
  requestId: number;
  batch: DbRequestsBatch | null;
  dbName: string;
  dbVersion: number;
} & (
  | {
      ok: true;
      response: DbState<TablesRecordTypeMap> | TableState<TableRecordType>;
    }
  | { ok: false; error: GenericError }
);
