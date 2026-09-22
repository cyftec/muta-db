import type { Database } from "./db-agent/models";
import type { DbSchema, TablesRecordTypeMap } from "./protocol";

export async function createDatabase(schema: DbSchema) {
  // TODO: use db-agent to send db-create request
}

export async function getDatabase<T extends TablesRecordTypeMap>(
  dbName: string,
  dbVersion: number,
): Promise<Database<T>> {
  return {} as any;
}
