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

export async function getAllDbSchemas(
  drive: OPFS,
): Promise<{ [DbName: string]: DbSchema }> {
  const dbs: { [DbName: string]: DbSchema } = {};
  const files = await drive.directory.files(DATABASE_ROOT);

  for (let opfsFile of files) {
    if (opfsFile.handle.kind === "file") {
      console.error(
        `Unknown file found in the database folder '${DATABASE_ROOT}' with name '${opfsFile.name}'`,
      );
      continue;
    }

    /**
     * TODO: validate if all the directory names are like
     * `${string}__${number}` or not. If not then some invalid
     * directory got created in current DATABASE_ROOT folder
     */

    const [dbName, dbVersionString] = opfsFile.name.split("__");

    /** TODO: rest of the logic to
     * - fetch the directory names and metadata.json files from
     * subdirectories (table-named)
     * - prepare the dbSchema from the directory names (db & tables)
     * & the metadata.json files
     * - push the schema into 'dbs' variable
     * - return the 'dbs' variable
     */

    dbs[dbName as string] = {} as DbSchema;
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
  const metadataJsonPath = `${dbDirPath}/${tableName}/metadata.json`;
  const metadataJsonContent = JSON.stringify(tableSchema, null, 2);
  await drive.file.write(metadataJsonPath, metadataJsonContent, true);
  /** TODO: create table and return table state
   */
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
