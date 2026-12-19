export type Comparable = number | string;
export type RuntimeJsonPrimitive = "null" | "boolean" | "number" | "string";

const isFiniteNumber = (value: unknown): value is number => {
  if (typeof value !== "number") return false;
  if (!Number.isFinite(value)) throw new Error("must be a finite number");
  return true;
};

type NonNumberJsonPrimitive = null | boolean | string;
const isNonNumberJsonPrimitive = (
  value: unknown,
): value is NonNumberJsonPrimitive =>
  value === null || typeof value === "string" || typeof value === "boolean";

export type JsonPrimitive = null | boolean | Comparable;
const isJsonPrimitive = (value: unknown): value is JsonPrimitive =>
  isFiniteNumber(value) || isNonNumberJsonPrimitive(value);

export type JsonPrimitiveArray = JsonPrimitive[];
const isJsonPrimitiveArray = (value: unknown): value is JsonPrimitiveArray => {
  if (!Array.isArray(value)) return false;
  for (let item of value) {
    if (!isJsonPrimitive(item)) return false;
  }
  return true;
};

export type JsonValue = JsonPrimitive | JsonPrimitiveArray;
export const isJsonValue = (value: unknown): value is JsonValue =>
  isJsonPrimitive(value) || isJsonPrimitiveArray(value);

export type JsonObject = { [key: string]: JsonValue };
export const isJsonObject = (obj: object): obj is JsonObject => {
  if (typeof obj !== "object" || obj === null || Array.isArray(obj))
    return false;

  for (const value of Object.values(obj)) {
    if (!isJsonValue(value)) return false;
  }

  return true;
};
