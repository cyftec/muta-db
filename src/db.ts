import type { Database } from "./db-agent/models";
import type { TablesRecordTypeMap } from "./protocol";

export async function getDatabase<T extends TablesRecordTypeMap>(
  dbName: string,
  dbVersion: number,
): Promise<Database<T>> {
  return {} as any;
}
