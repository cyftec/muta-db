import {
  DataStore,
  DataStoreSchema,
  LedgerNameAndLedgerEntryMap,
} from "./models";

export async function createDataStore<T extends LedgerNameAndLedgerEntryMap>(
  schema: DataStoreSchema<T>,
) {
  /**
   *
   */
}

export async function getDataStore<T extends LedgerNameAndLedgerEntryMap>(
  dbName: string,
  dbVersion: number,
): Promise<DataStore<T>> {
  return {} as any;
}
