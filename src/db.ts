import type { Database } from "./db-agent/models";
import type { JsonObject, TableSchema } from "./protocol";

export async function getSavedDbMetadata(): Promise<DbSchema | null> {
  return {} as any;
}

export async function getDatabase<T extends TableSchema>(options: {
  name: string;
  version: number;
  tables: readonly (keyof T & string)[];
  initialVersion?: number;
}): Promise<Database<T>> {
  return {} as any;
}
