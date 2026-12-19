import {
  Comparable,
  JsonObject,
  JsonPrimitive,
  RuntimeJsonPrimitive,
} from "./json";

/**
 * MUTATION models
 */

export type WhereOpTarget = "first-entry" | "every-entry";

export type WhereOperator =
  | { target: WhereOpTarget; op: "eq"; value: JsonPrimitive }
  | { target: WhereOpTarget; op: "neq"; value: JsonPrimitive }
  | { target: WhereOpTarget; op: "gt"; value: Comparable }
  | { target: WhereOpTarget; op: "gte"; value: Comparable }
  | { target: WhereOpTarget; op: "lt"; value: Comparable }
  | { target: WhereOpTarget; op: "lte"; value: Comparable }
  | { target: WhereOpTarget; op: "in"; values: JsonPrimitive[] }
  | { target: WhereOpTarget; op: "isNull" }
  | { target: WhereOpTarget; op: "isNotNull" }
  | { target: WhereOpTarget; op: "like"; pattern: string }
  | { target: WhereOpTarget; op: "between"; min: Comparable; max: Comparable };

export type WhereClause = Record<string, WhereOperator>;

export type Mutation = {
  timestamp: number;
  storeName: string;
  storeVersion: number;
  ledgerName: string;
} & (
  | {
      type: "add-entry";
      where: null;
      input: JsonObject;
    }
  | {
      type: "update-entry";
      where: WhereClause;
      input: JsonObject;
    }
  | {
      type: "delete-entry";
      where: WhereClause;
      input: null;
    }
);

/**
 * STATE models
 */

export type LedgerEntry = { id: number } & Record<string, JsonPrimitive>;

export type NewLedgerEntry<R extends LedgerEntry> = Omit<R, "id"> & {
  id: 0;
};

export type LedgerEntryAttribute<T extends JsonPrimitive> = {
  isIdAttribute: boolean;
  name: string;
  runtimeTypeUnion: RuntimeJsonPrimitive[];
  comptimeType: T;
  foreignLedgerName: string | null;
  checks: () => boolean;
};

export type LedgerSchema<R extends LedgerEntry> = {
  name: string;
  attributes: LedgerEntryAttribute<JsonPrimitive>[];
  newEntry: NewLedgerEntry<R>;
};

export type DataStoreSchema<Map extends LedgerNameAndLedgerEntryMap> = {
  name: string;
  version: number;
} & {
  [LedgerName in keyof Map]: LedgerSchema<Map[LedgerName]>;
};

export type LedgerNameAndLedgerEntryMap = { [ledgerName: string]: LedgerEntry };

export type LedgerState<R extends LedgerEntry> = {
  storeName: string;
  storeVersion: number;
  ledgerName: string;
  newEntry: R;
  entries: R[];
};

export type DataStoreState<Map extends LedgerNameAndLedgerEntryMap> = {
  name: string;
  version: number;
} & {
  [LedgerName in keyof Map]: {
    newEntry: Map[LedgerName];
    entries: Map[LedgerName][];
  };
};

export type WhereInput<T extends LedgerEntry> = {
  readonly [K in keyof T]?: WhereOperator | JsonPrimitive;
};

export interface Ledger<TEntry extends LedgerEntry> {
  get newEntry(): NewLedgerEntry<TEntry>;
  get list(): TEntry[];
  get(entryId: number): TEntry;
  add(entry: NewLedgerEntry<TEntry>): Promise<TEntry>;
  update(entry: TEntry): Promise<TEntry>;
  delete(entryId: number): Promise<void>;
  where(clause: WhereInput<TEntry>): {
    updateFirst(partial: Partial<TEntry>): Promise<TEntry | undefined>;
    updateAll(partial: Partial<TEntry>): Promise<TEntry[]>;
    deleteFirst(): Promise<TEntry | undefined>;
    deleteAll(): Promise<TEntry[]>;
  } & {
    or(clause: WhereInput<TEntry>): Ledger<TEntry>["where"];
  };
}

export type DataStore<T extends LedgerNameAndLedgerEntryMap> = {
  readonly [LedgerName in keyof T]: Ledger<T[LedgerName]>;
} & {
  get name(): string;
  get version(): number;
};
