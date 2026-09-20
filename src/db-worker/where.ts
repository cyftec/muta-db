import type { JsonValue } from "../protocol/json.ts";
import type {
  ComparableValue,
  TableRecord,
  WhereClause,
  WhereInput,
  WhereOperator,
} from "../protocol/index.ts";
export function isEqualTo(value: JsonValue): WhereOperator {
  return { op: "eq", value };
}

export function isNotEqualTo(value: JsonValue): WhereOperator {
  return { op: "neq", value };
}

export function isGreaterThan(value: ComparableValue): WhereOperator {
  return { op: "gt", value };
}

export function isGreaterThanOrEqualTo(value: ComparableValue): WhereOperator {
  return { op: "gte", value };
}

export function isLessThan(value: ComparableValue): WhereOperator {
  return { op: "lt", value };
}

export function isLessThanOrEqualTo(value: ComparableValue): WhereOperator {
  return { op: "lte", value };
}

export function isBetween(
  min: ComparableValue,
  max: ComparableValue,
): WhereOperator {
  return { op: "between", min, max };
}

export function isIn(values: JsonValue[]): WhereOperator {
  return { op: "in", values };
}

export function isLike(pattern: string): WhereOperator {
  return { op: "like", pattern };
}

export function isNull(): WhereOperator {
  return { op: "isNull" };
}

export function isNotNull(): WhereOperator {
  return { op: "isNotNull" };
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function likePatternToRegExp(pattern: string): RegExp {
  const escaped = escapeRegExp(pattern).replace(/%/g, ".*").replace(/_/g, ".");
  return new RegExp(`^${escaped}$`, "i");
}

function compareComparable(
  fieldValue: JsonValue | undefined,
  bound: ComparableValue,
): number | null {
  if (typeof fieldValue === "number" && typeof bound === "number") {
    if (fieldValue === bound) return 0;
    return fieldValue > bound ? 1 : -1;
  }
  if (typeof fieldValue === "string" && typeof bound === "string") {
    if (fieldValue === bound) return 0;
    return fieldValue > bound ? 1 : -1;
  }
  return null;
}

function isWithinBounds(
  fieldValue: JsonValue | undefined,
  min: ComparableValue,
  max: ComparableValue,
): boolean {
  const lower = compareComparable(fieldValue, min);
  const upper = compareComparable(fieldValue, max);
  if (lower === null || upper === null) return false;
  return lower >= 0 && upper <= 0;
}

function matchOperator(
  fieldValue: JsonValue | undefined,
  operator: WhereOperator,
): boolean {
  switch (operator.op) {
    case "eq":
      return fieldValue === operator.value;
    case "neq":
      return fieldValue !== operator.value;
    case "gt": {
      const compared = compareComparable(fieldValue, operator.value);
      return compared !== null && compared > 0;
    }
    case "gte": {
      const compared = compareComparable(fieldValue, operator.value);
      return compared !== null && compared >= 0;
    }
    case "lt": {
      const compared = compareComparable(fieldValue, operator.value);
      return compared !== null && compared < 0;
    }
    case "lte": {
      const compared = compareComparable(fieldValue, operator.value);
      return compared !== null && compared <= 0;
    }
    case "between":
      return isWithinBounds(fieldValue, operator.min, operator.max);
    case "in":
      return operator.values.some((value) => value === fieldValue);
    case "like":
      return (
        typeof fieldValue === "string" &&
        likePatternToRegExp(operator.pattern).test(fieldValue)
      );
    case "isNull":
      return fieldValue === null || fieldValue === undefined;
    case "isNotNull":
      return fieldValue !== null && fieldValue !== undefined;
  }
}

export function filterRecords(
  records: readonly TableRecord[],
  where: WhereClause,
): TableRecord[] {
  return records.filter((record) => {
    for (const [field, operator] of Object.entries(where)) {
      if (!matchOperator(record[field], operator)) return false;
    }
    return true;
  });
}
