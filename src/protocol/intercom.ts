import type { GenericError } from "../db-worker/errors.ts";
import type { JsonObject } from "./json.ts";
import type {
  DbSchema,
  DbState,
  TableRecordType,
  TablesRecordTypeMap,
  TableState,
  WhereClause,
} from "./models.ts";

export type QueryRequest =
  | {
      dbName: string;
      dbVersion: number;
      target: "database";
      type: "get-state";
    }
  | {
      dbName: string;
      dbVersion: number;
      target: "table";
      type: "get-state";
      tableName: string;
    };
export type DbMutationRequest = {
  dbName: string;
  dbVersion: number;
  type: "migrate-db";
  to: DbSchema;
  from: DbSchema | null;
};
export type DbRequestType = (QueryRequest | DbMutationRequest)["type"];

export type TableMutationRequest =
  | {
      dbName: string;
      dbVersion: number;
      type: "add-record";
      tableName: string;
      where: null;
      input: JsonObject;
    }
  | {
      dbName: string;
      dbVersion: number;
      type: "update-record";
      tableName: string;
      where: WhereClause;
      input: JsonObject;
    }
  | {
      dbName: string;
      dbVersion: number;
      type: "delete-record";
      tableName: string;
      where: WhereClause;
      input: null;
    };
export type TableRequestType = (QueryRequest | TableMutationRequest)["type"];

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
  batch: DbRequestsBatch | null;
  request: QueryRequest | DbMutationRequest | TableMutationRequest;
};
export type DbWorkerResponse = {
  identity: "db-worker-response";
  requestId: number;
  batch: DbRequestsBatch | null;
} & (
  | {
      ok: true;
      response: DbState<TablesRecordTypeMap> | TableState<TableRecordType>;
    }
  | { ok: false; error: GenericError }
);
export type DbMutation = DbMutationRequest | TableMutationRequest;
