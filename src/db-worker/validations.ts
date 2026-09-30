import type {
  DbAgentRequest,
  DbSchema,
  JsonObject,
  TableSchema,
} from "../protocol";
import { DatabaseError } from "./errors";
import type { OPFS, OpfsFile } from "./opfs";
import { getAllSavedDbSchemas } from "./storage";
import { DATABASE_ROOT } from "./utils";

export const asyncThrowIf = {
  directoryAlreadyExists: async (drive: OPFS, dirPath: string) => {
    if (await drive.directory.exists(dirPath))
      throw new DatabaseError(
        "DRIVE_ERROR",
        `Directory at path '${dirPath}' already exists.`,
      );
  },
  fileDoesNotExist: async (drive: OPFS, filePath: string) => {
    if (!(await drive.file.exists(filePath)))
      throw new DatabaseError(
        "FILE_NOT_FOUND",
        `File '${filePath}' does not exist.`,
      );
  },
  notAValidNewDbSchema: async (dbSchema: DbSchema, drive: OPFS) => {
    const { name, version, tables } = dbSchema;
    throwIf.notAValidDbNameAndVersion(name, version);
    const dbDirName = `${name}__${version}`;
    const dbDirPath = `${DATABASE_ROOT}/${dbDirName}`;

    await asyncThrowIf.directoryAlreadyExists(drive, dbDirPath);
    throwIf.anyTableSchemaHasInvalidLastAddedRecord(tables);

    for (let [tableName, tableSchema] of Object.entries(dbSchema.tables)) {
      throwIf.notAValidTableRecord(
        tableName,
        tableSchema.columns,
        tableSchema.newRecordValue,
      );
    }

    // TODO: other validations if any
  },
  dbSchemaIsNotSaved: async (drive: OPFS, dbSchema: DbSchema) => {
    const allSavedDbSchemas = await getAllSavedDbSchemas(drive);
    const savedSchema = allSavedDbSchemas.find((s) => s.name === dbSchema.name);
    if (!savedSchema)
      throw new DatabaseError(
        "DB_CREATE_ERROR",
        `No db schema found with with name - '${dbSchema.name}'.`,
      );
  },
};

export const throwIf = {
  anyTableSchemaHasInvalidLastAddedRecord: (schemas: TableSchema[]) => {
    if (Object.values(schemas).some((table) => table.lastAddedRecord.id !== 0))
      throw new DatabaseError(
        "DB_CREATE_ERROR",
        `The 'lastAddedRecord.id' must be set to '0' while creating new table.`,
      );
  },
  notADirectory: (opfsFile: OpfsFile) => {
    if (opfsFile.handle.kind === "file") {
      throw new DatabaseError(
        "NOT_A_DIRECTORY",
        `OPFS file '${opfsFile.name}' is not a directory`,
      );
    }
  },
  notAValidDbRequest: (request: any) => {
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
  },
  notAValidTableRecord: (
    tableName: string,
    columns: TableSchema["columns"],
    record: JsonObject,
  ) => {
    for (const column of columns) {
      const {
        name,
        data,
        nullable,
        maxSize,
        foreignTable,
        check,
        autoIncrement,
        default: devaultValue,
      } = column;
      if (!(name in record)) {
        throw new DatabaseError(
          "INVALID_TABLE_RECORD",
          `Column '${name}' missing in the record \n${JSON.stringify(record)} but is required in table '${tableName}'.`,
        );
      }

      // TODO: Other column validations for the table
    }
  },
  notAValidDbNameAndVersion: (
    dbName: string | undefined,
    dbVersion: number,
  ) => {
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
  },
};
