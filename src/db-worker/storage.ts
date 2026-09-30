import type {
  DbSchema,
  DbState,
  TableRecordType,
  TableSchema,
  TablesRecordTypeMap,
  TableState,
} from "../protocol";
import type { OPFS } from "./opfs.ts";
import { DATABASE_ROOT } from "./utils";
import { asyncThrowIf, throwIf } from "./validations.ts";

const getDbDirName = (dbName: string, dbVersion: number) =>
  `${dbName}__${dbVersion}`;

const getDbDirPath = (dbDirName: string) => `${DATABASE_ROOT}/${dbDirName}`;
const getTableDirPath = (dbDirPath: string, tableName: string) =>
  `${dbDirPath}/${encodeURIComponent(tableName)}`;

export async function getAllSavedDbSchemas(drive: OPFS): Promise<DbSchema[]> {
  const dbs: DbSchema[] = [];
  const dirItems = await drive.directory.items(DATABASE_ROOT);

  for (let dbFolder of dirItems) {
    throwIf.notADirectory(dbFolder);
    const [dbName, dbVersionString] = dbFolder.name.split("__");
    const dbVersion = +(dbVersionString || "");
    throwIf.notAValidDbNameAndVersion(dbName, dbVersion);
    const dbDirPath = getDbDirPath(dbFolder.name);
    const dbDirItems = await drive.directory.items(dbDirPath);
    const tables: DbSchema["tables"] = [];
    for (const tableDir of dbDirItems) {
      if (tableDir.handle.kind !== "directory") continue;
      const metadataPath = `${dbDirPath}/${tableDir.name}/metadata.json`;
      await asyncThrowIf.fileDoesNotExist(drive, metadataPath);
      tables.push(
        JSON.parse(await drive.file.content(metadataPath)) as TableSchema,
      );
    }
    dbs.push({ name: dbName as string, version: dbVersion, tables });
  }

  return dbs;
}

export async function getDbState(
  drive: OPFS,
  dbName: string,
  dbVersion: number,
): Promise<DbState<TablesRecordTypeMap>> {
  throwIf.notAValidDbNameAndVersion(dbName, dbVersion);
  const dbDirName = getDbDirName(dbName, dbVersion);
  const dbDirPath = getDbDirPath(dbDirName);
  const dbDirItems = await drive.directory.items(dbDirPath);
  const dbState: DbState<TablesRecordTypeMap> = {};
  for (const tableDir of dbDirItems) {
    if (tableDir.handle.kind !== "directory") continue;
    const tableDirPath = `${dbDirPath}/${tableDir.name}`;
    const tableDirItems = await drive.directory.items(tableDirPath);
    const [metadataFile, mutationFiles] = [];

    const metadataPath = `${tableDirPath}/metadata.json`;
    await asyncThrowIf.fileDoesNotExist(drive, metadataPath);
    const 
    tables.push(
      JSON.parse(await drive.file.content(metadataPath)) as TableSchema,
    );
  }
  dbs.push({ name: dbName as string, version: dbVersion, tables });

  return dbState;
}

export async function createTable(
  drive: OPFS,
  dbName: string,
  dbVersion: number,
  tableName: string,
  tableSchema: TableSchema,
): Promise<TableState<TableRecordType>> {
  throwIf.notAValidDbNameAndVersion(dbName, dbVersion);
  const dbDirName = getDbDirName(dbName, dbVersion);
  const dbDirPath = getDbDirPath(dbDirName);
  const tableDirPath = getTableDirPath(dbDirPath, tableName);
  const metadataJsonPath = `${tableDirPath}/metadata.json`;
  const metadataJsonContent = JSON.stringify(tableSchema, null, 2);
  await drive.file.write(metadataJsonPath, metadataJsonContent, true);

  return {
    tableName,
    newRecord: tableSchema.newRecordValue,
    records: [],
  };
}

export async function createDb(
  dbSchema: DbSchema,
  drive: OPFS,
): Promise<DbState<TablesRecordTypeMap>> {
  await asyncThrowIf.notAValidNewDbSchema(dbSchema, drive);

  const dbState = {} as DbState<TablesRecordTypeMap>;
  const { name, version, tables } = dbSchema;
  for (let [tableName, tableSchema] of Object.entries(tables)) {
    const tableState = await createTable(
      drive,
      name,
      version,
      tableName,
      tableSchema,
    );
    const { tableName: _tableName, ...tableStateWithoutName } = tableState;
    dbState[tableName] = tableStateWithoutName;
  }
  await asyncThrowIf.dbSchemaIsNotSaved(drive, dbSchema);
  return dbState;
}

export async function loadTableState(
  drive: OPFS,
  tableName: string,
): Promise<StoredMutation[]> {
  const tableDirPath = getTableDirPath(this.dbDirPath, tableName);
  const files = await drive.directory.items(tableDirPath);
  const mutations = files.sort(
    (a, b) => Number(a.name.slice(0, -5)) - Number(b.name.slice(0, -5)),
  );
  return Promise.all(
    mutations.map(async (mutation) => {
      const data: unknown = await mutation.file.json();
      return data as StoredMutation;
    }),
  );
}

export async function saveTableMutation(
  drive: OPFS,
  tableName: string,
  mutation: StoredMutation,
): Promise<void> {
  let timestamp = await this.nextTimestamp();
  let path = `${this.directory(tableName)}/${timestamp}.json`;
  while (await drive.file.exists(path)) {
    timestamp = await this.nextTimestamp();
    path = `${this.directory(tableName)}/${timestamp}.json`;
  }
  await drive.file.write(path, JSON.stringify(mutation), true);
}
