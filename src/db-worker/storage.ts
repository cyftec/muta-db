import { DatabaseError } from "./errors.ts";
import type { OPFS } from "./opfs.ts";
import type { BaseStoredMutation } from "./types.ts";

const DATABASE_ROOT = "root/events-db";

function databaseDirectory(name: string): string {
  return `${DATABASE_ROOT}/${name}`;
}

function eventsDirectory(name: string): string {
  return `${databaseDirectory(name)}/events`;
}

function eventFilePath(name: string, eventId: string): string {
  return `${eventsDirectory(name)}/${eventId}.json`;
}

function parseMutation(content: string): StoredMutation {
  const parsed = JSON.parse(content) as unknown;
  if (typeof parsed !== "object" || parsed === null) {
    throw new DatabaseError(
      "INVALID_STORAGE",
      "Mutation file must contain a JSON object",
    );
  }
  const event = parsed as BaseStoredMutation;
  if (typeof event.id !== "string" || event.id.length === 0) {
    throw new DatabaseError(
      "INVALID_STORAGE",
      "Mutation file is missing a valid id",
    );
  }
  if (event.type !== "data" && event.type !== "version") {
    throw new DatabaseError(
      "INVALID_STORAGE",
      "Mutation file is missing a valid mutation type",
    );
  }
  return event;
}

export class MutationStorage {
  constructor(
    private readonly drive: OPFS,
    private readonly databaseName: string,
  ) {}

  async load(): Promise<StoredMutation[]> {
    const directory = eventsDirectory(this.databaseName);
    const exists = await this.drive.directory.exists(directory);
    if (!exists) return [];

    const items = await this.drive.directory.items(directory);
    const events: StoredMutation[] = [];
    for (const item of items) {
      if (!item.endsWith(".json")) continue;
      const content = await this.drive.file.content(`${directory}/${item}`);
      events.push(parseMutation(content));
    }
    return events;
  }

  async append(event: StoredMutation): Promise<void> {
    const directory = eventsDirectory(this.databaseName);
    const directoryExists = await this.drive.directory.exists(directory);
    if (!directoryExists) {
      await this.drive.directory.create(directory, true);
    }

    const path = eventFilePath(this.databaseName, event.id);
    const exists = await this.drive.file.exists(path);
    if (exists) {
      throw new DatabaseError(
        "DUPLICATE_EVENT",
        `Mutation file already exists: ${event.id}`,
      );
    }

    await this.drive.file.create(path, JSON.stringify(event, null, 2));
  }
}
