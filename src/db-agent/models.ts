import type {
  JsonValue,
  NewTableRecord,
  TableRecordType,
  TablesRecordTypeMap,
  WhereOperator,
} from "../protocol";

export type WhereInput<T extends TableRecordType> = {
  readonly [K in keyof T]?: WhereOperator | JsonValue;
};

export interface WhereQueryApi<TRecord extends TableRecordType> {
  updateFirst(partial: Partial<TRecord>): Promise<TRecord | undefined>;
  updateAll(partial: Partial<TRecord>): Promise<TRecord[]>;
  deleteFirst(): Promise<TRecord | undefined>;
  deleteAll(): Promise<TRecord[]>;
}

export interface Table<TRecord extends TableRecordType> {
  get newRecord(): NewTableRecord<TRecord>;
  get list(): TRecord[];
  get(recordId: number): TRecord;
  add(record: NewTableRecord<TRecord>): Promise<TRecord>;
  update(record: TRecord): Promise<TRecord>;
  delete(recordId: number): Promise<void>;
  where(clause: WhereInput<TRecord>): WhereQueryApi<TRecord> & {
    or(clause: WhereInput<TRecord>): Table<TRecord>["where"];
  };
}

export type Database<T extends TablesRecordTypeMap> = {
  readonly [TableName in keyof T]: Table<T[TableName]>;
} & {
  get name(): string;
  get version(): number;
};
