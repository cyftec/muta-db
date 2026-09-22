export type OpfsFile = { name: string; handle: FileSystemFileHandle };

export type OPFS = {
  readonly directory: {
    readonly create: (paths: string[]) => Promise<void>;
    readonly exists: (dirPath: string) => Promise<boolean>;
    readonly files: (
      dirPath: string,
      createDirIfNotExists?: boolean,
    ) => Promise<OpfsFile[]>;
    readonly delete: (dirPath: string) => Promise<void>;
  };
  readonly file: {
    readonly exists: (filePath: string) => Promise<boolean>;
    readonly content: (filePath: string) => Promise<string>;
    readonly write: (
      filePath: string,
      content: string,
      newFile?: boolean,
    ) => Promise<void>;
    readonly delete: (filePath: string) => Promise<void>;
  };
};

export class OpfsError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "OpfsError";
  }
}

export const OPFS = (function () {
  if (typeof navigator?.storage?.getDirectory !== "function") {
    throw new OpfsError(
      "OPFS_NOT_SUPPORTED",
      "OPFS is not supported in current browser",
    );
  }

  function _parsePath(path: string): string[] {
    const parts = path.split("/").filter(Boolean);
    return _ensureCorrectRoot(parts);
  }

  function _ensureCorrectRoot(pathParts: string[]): string[] {
    if (pathParts[0] !== "root") {
      throw new OpfsError(
        "INCORRECT_ROOT_DIR",
        `Incorrect root folder named '${pathParts[0]}'`,
      );
    }
    return pathParts;
  }

  function _ensureNotRoot(pathParts: string[]): string[] {
    if (pathParts.length === 1) {
      _ensureCorrectRoot(pathParts);
      throw new OpfsError("DIR_ROOT", "Root directory");
    }
    return pathParts;
  }

  function _getParentPath(pathParts: string[]): string {
    return pathParts.slice(0, -1).join("/");
  }

  async function _getParentDir(
    pathParts: string[],
  ): Promise<FileSystemDirectoryHandle> {
    return await _getDirHandle(_getParentPath(pathParts));
  }

  async function _getDirHandle(
    path: string,
    createIfNotExist?: boolean,
  ): Promise<FileSystemDirectoryHandle> {
    const parts = _parsePath(path);
    let dir = await navigator.storage.getDirectory();

    for (const part of parts.slice(1)) {
      try {
        dir = await dir.getDirectoryHandle(part, {
          create: !!createIfNotExist,
        });
      } catch (error) {
        if (error instanceof DOMException) {
          if (error.name === "NotFoundError") {
            throw new OpfsError("DIR_NOT_EXIST", "Directory doesn't exist");
          }
          if (error.name === "TypeMismatchError") {
            throw new OpfsError("NOT_A_DIR", "Not a directory");
          }
        }
        throw error;
      }
    }

    return dir;
  }

  async function _getFileHandle(path: string): Promise<FileSystemFileHandle> {
    const parts = _ensureNotRoot(_parsePath(path));
    const fileName = parts.at(-1)!;
    const parentDir = await _getParentDir(parts);

    try {
      return await parentDir.getFileHandle(fileName);
    } catch (error) {
      if (error instanceof DOMException) {
        if (error.name === "NotFoundError") {
          throw new OpfsError("NOT_A_FILE", "Not a file");
        }
        if (error.name === "TypeMismatchError") {
          throw new OpfsError("NOT_A_FILE", "Not a file");
        }
      }
      throw error;
    }
  }

  async function _writeFile(
    handle: FileSystemFileHandle,
    content: string,
  ): Promise<void> {
    const writable = await handle.createWritable();
    await writable.write(content);
    await writable.close();
  }

  const directory: OPFS["directory"] = {
    async create(paths: string[], createIfNotExist?: boolean): Promise<void> {
      for (let path of paths) {
        await _getDirHandle(path, createIfNotExist);
      }
    },

    async exists(dirPath: string): Promise<boolean> {
      try {
        await _getDirHandle(dirPath);
      } catch (error) {
        return false;
      }
      return true;
    },

    async files(
      dirPath: string,
      createDirIfNotExists?: boolean,
    ): Promise<OpfsFile[]> {
      const dir = await _getDirHandle(dirPath, createDirIfNotExists);
      const filesList: OpfsFile[] = [];

      for await (const [name, handle] of dir.entries()) {
        if (handle.kind === "file") filesList.push({ name, handle });
      }

      return filesList.sort((a, b) => a.name.localeCompare(b.name));
    },

    async delete(dirPath: string): Promise<void> {
      const parts = _ensureNotRoot(_parsePath(dirPath));
      const dirName = parts.at(-1)!;
      const parentDir = await _getParentDir(parts);

      try {
        await parentDir.removeEntry(dirName, { recursive: true });
      } catch (error) {
        if (error instanceof DOMException && error.name === "NotFoundError") {
          throw new OpfsError("DIR_NOT_EXIST", "Directory doesn't exist");
        }
        throw error;
      }
    },
  };

  const file: OPFS["file"] = {
    async exists(filePath: string): Promise<boolean> {
      const parts = _ensureNotRoot(_parsePath(filePath));
      const fileName = parts.at(-1)!;
      const parentPath = _getParentPath(parts);

      if (!(await directory.exists(parentPath))) return false;

      try {
        const parentDir = await _getDirHandle(parentPath);
        await parentDir.getFileHandle(fileName);
        return true;
      } catch (error) {
        const domError =
          error instanceof DOMException &&
          (error.name === "NotFoundError" ||
            error.name === "TypeMismatchError");
        const notAFileError =
          error instanceof OpfsError && error.code === "NOT_A_FILE";

        if (domError || notAFileError) {
          return false;
        }
        throw error;
      }
    },

    async content(filePath: string): Promise<string> {
      const handle = await _getFileHandle(filePath);
      return (await handle.getFile()).text();
    },

    async write(
      filePath: string,
      content: string,
      newFile?: boolean,
    ): Promise<void> {
      const parts = _ensureNotRoot(_parsePath(filePath));
      const fileName = parts.at(-1)!;
      const parentDir = await _getParentDir(parts);

      if (newFile) {
        const existingFile = await parentDir.getFileHandle(fileName);
        if (existingFile)
          throw new OpfsError("FILE_EXISTS", "File already exists");
      }

      const handle = await parentDir.getFileHandle(fileName, { create: true });
      await _writeFile(handle, content);
    },

    async delete(filePath: string): Promise<void> {
      const parts = _ensureNotRoot(_parsePath(filePath));
      const fileName = parts.at(-1)!;
      const parentDir = await _getParentDir(parts);

      try {
        await parentDir.removeEntry(fileName);
      } catch (error) {
        if (error instanceof DOMException && error.name === "NotFoundError") {
          throw new OpfsError("NOT_A_FILE", "Not a file");
        }
        throw error;
      }
    },
  };

  const opfsDrive: OPFS = { directory, file };

  return opfsDrive;
})();
