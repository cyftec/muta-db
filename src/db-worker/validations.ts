import type {
  DbAgentRequest,
  DbSchema,
  JsonObject,
  TableSchema,
} from "../protocol";
import { DATABASE_ROOT } from "./constants";
import { DatabaseError } from "./errors";
import type { OPFS } from "./opfs";

export const validDbRequest = (request: any): DbAgentRequest => {
  if (
    typeof request !== "object" ||
    request === null ||
    (request as Partial<DbAgentRequest>).identity !== "db-agent-request"
  ) {
    throw new DatabaseError(
      "INVALID_REQUEST",
      "Invalid events-db request received from the main thread.",
    );
  }
  return request as DbAgentRequest;
};

export function validRecord(
  tableName: string,
  columns: TableSchema["columns"],
  record: JsonObject,
) {
  for (const column of columns) {
    const { name: columnName, type, constraints } = column;
    if (!(columnName in record)) {
      throw new DatabaseError(
        "INVALID_TABLE_RECORD",
        `Column '${columnName}' missing in the record \n${JSON.stringify(record)} but is required in table '${tableName}'.`,
      );
    }

    // TODO: Other column validations for the table
  }
}

export function validDbNameAndVersion(dbName: string, dbVersion: number) {
  if (!dbName)
    throw new DatabaseError(
      "DB_CREATE_ERROR",
      `Database name must be a valid string. Found '${dbName}'.`,
    );

  if (typeof dbVersion !== "number")
    throw new DatabaseError(
      "DB_CREATE_ERROR",
      `Database version must be a valid number. Found '${dbVersion}'.`,
    );

  if (dbVersion < 1)
    throw new DatabaseError(
      "DB_CREATE_ERROR",
      `Database version must be a natural number starting from '1'. Found '${dbVersion}'.`,
    );
}

export async function validNewDbSchema(
  dbSchema: DbSchema,
  drive: OPFS,
): Promise<DbSchema> {
  const { name, version, tables } = dbSchema;
  validDbNameAndVersion(name, version);
  const dbDirName = `${name}__${version}`;
  const dbDirPath = `${DATABASE_ROOT}/${dbDirName}`;

  if (await drive.directory.exists(dbDirPath))
    throw new DatabaseError(
      "DB_CREATE_ERROR",
      `A database with name '${name}' and version '${version}' already exists.`,
    );

  if (Object.values(tables).some((table) => table.lastAddedRecord.id !== 0))
    throw new DatabaseError(
      "DB_CREATE_ERROR",
      `The 'lastAddedRecord.id' must be set to '0' while creating new table.`,
    );

  for (let [tableName, tableSchema] of Object.entries(dbSchema.tables)) {
    validRecord(tableName, tableSchema.columns, tableSchema.newRecordValue);
  }

  // TODO: other validations if any

  return dbSchema;
}
