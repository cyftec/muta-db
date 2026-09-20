import type { MutationType, TableSchema } from "../protocol/index.ts";

export interface BaseStoredMutation {
  id: string;
  timestamp: number;
  type: MutationType;
}

export function isDataMutation(
  event: StoredMutation,
): event is DataStoredMutation {
  return event.type === "table-update";
}

export function isVersionMutation(
  event: StoredMutation,
): event is VersionStoredMutation {
  return event.type === "db-upgrade";
}
