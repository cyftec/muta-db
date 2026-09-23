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
import { validDbNameAndVersion, validNewDbSchema } from "./validations.ts";

const getDbDirName = (dbName: string, dbVersion: number) =>
  `${dbName}__${dbVersion}`;

const getDbDirPath = (dbDirName: string) => `${DATABASE_ROOT}/${dbDirName}`;
const getTableDirPath = (dbDirPath: string, tableName: string) =>
  `${dbDirPath}/${encodeURIComponent(tableName)}`;

export async function getAllDbSchemas(
  drive: OPFS,
): Promise<{ [DbName: string]: DbSchema }> {
  const dbs: { [DbName: string]: DbSchema } = {};
  const dirItems = await drive.directory.items(DATABASE_ROOT);

  for (let dbFolder of dirItems) {
    if (dbFolder.handle.kind === "file") {
      console.error(
        `Unknown file found in the database folder '${DATABASE_ROOT}' with name '${dbFolder.name}'`,
      );
      continue;
    }

    /**
     * TODO: validate if all the directory names are like
     * `${string}__${number}` or not. If not then some invalid
     * directory got created in current DATABASE_ROOT folder
     */

    const separator = dbFolder.name.lastIndexOf("__");
    const dbName = dbFolder.name.slice(0, separator);
    const dbVersion = Number(dbFolder.name.slice(separator + 2));
    if (separator <= 0 || !Number.isInteger(dbVersion) || dbVersion < 1)
      continue;

    /** TODO: rest of the logic to
     * - fetch the directory names and metadata.json files from
     * subdirectories (table-named)
     * - prepare the dbSchema from the directory names (db & tables)
     * & the metadata.json files
     * - push the schema into 'dbs' variable
     * - return the 'dbs' variable
     */

    const tables: DbSchema["tables"] = {};
    const tableEntries = await drive.directory.items(
      getDbDirPath(dbFolder.name),
    );
    for (const table of tableEntries) {
      if (table.handle.kind !== "directory") continue;
      const metadataPath = `${getDbDirPath(dbFolder.name)}/${table.name}/metadata.json`;
      if (!(await drive.file.exists(metadataPath))) continue;
      tables[decodeURIComponent(table.name)] = JSON.parse(
        await drive.file.content(metadataPath),
      ) as TableSchema;
    }
    dbs[dbName] = { name: dbName, version: dbVersion, tables };
  }

  return dbs;
}

export async function createTable(
  drive: OPFS,
  dbName: string,
  dbVersion: number,
  tableName: string,
  tableSchema: TableSchema,
): Promise<TableState<TableRecordType>> {
  validDbNameAndVersion(dbName, dbVersion);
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
  const { name, version, tables } = await validNewDbSchema(dbSchema, drive);
  const dbState = {} as DbState<TablesRecordTypeMap>;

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

  /** TODO: Once new db creation is done,
   * - fetch the db schema (files from OPFS) using 'getAllDbSchemas'
   * - match it with input dbSchema
   * - if matched incorrect, throw error, cleanup incorrectly created db
   * - if matched correct, prepare the db-state and return it
   */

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
