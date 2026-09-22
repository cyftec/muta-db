export type JsonRuntimePrimitive = "null" | "boolean" | "number" | "string";
export type JsonPrimitive = null | boolean | number | string;
export type JsonValue =
  | JsonPrimitive
  | JsonValue[]
  | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export class JsonValueError extends TypeError {
  constructor(path: string, reason: string) {
    super(`Record must be JSON-safe: ${path} ${reason}`);
    this.name = "JsonValueError";
  }
}

function validate(
  value: unknown,
  path: string,
  ancestors: Set<object>,
): asserts value is JsonValue {
  if (value === null || typeof value === "string" || typeof value === "boolean")
    return;

  if (typeof value === "number") {
    if (!Number.isFinite(value))
      throw new JsonValueError(path, "must be a finite number");
    return;
  }

  if (typeof value !== "object") {
    throw new JsonValueError(path, `contains unsupported ${typeof value}`);
  }

  if (ancestors.has(value)) throw new JsonValueError(path, "contains a cycle");
  ancestors.add(value);

  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index += 1) {
      if (!(index in value))
        throw new JsonValueError(`${path}[${index}]`, "is a sparse array item");
      validate(value[index], `${path}[${index}]`, ancestors);
    }
  } else {
    const prototype = Object.getPrototypeOf(value);
    if (prototype !== Object.prototype && prototype !== null) {
      throw new JsonValueError(
        path,
        "must contain only plain objects and arrays",
      );
    }
    for (const key of Object.keys(value)) {
      validate(
        (value as Record<string, unknown>)[key],
        `${path}.${key}`,
        ancestors,
      );
    }
    if (Object.getOwnPropertySymbols(value).length > 0) {
      throw new JsonValueError(path, "must not contain symbol properties");
    }
  }

  ancestors.delete(value);
}

export function toJsonObject(value: unknown): JsonObject {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new JsonValueError("record", "must be an object");
  }
  validate(value, "record", new Set());
  return JSON.parse(JSON.stringify(value)) as JsonObject;
}

export function cloneJson<T extends JsonValue>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
