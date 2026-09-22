import type {
  ComparableValue,
  WhereOperationTarget,
  WhereOperator,
} from "../protocol/index.ts";
import type { JsonValue } from "../protocol/json.ts";

export class Where {
  static isEqualTo(
    target: WhereOperationTarget,
    value: JsonValue,
  ): WhereOperator {
    return { op: "eq", target, value };
  }

  static isNotEqualTo(
    target: WhereOperationTarget,
    value: JsonValue,
  ): WhereOperator {
    return { op: "neq", target, value };
  }

  static isGreaterThan(
    target: WhereOperationTarget,
    value: ComparableValue,
  ): WhereOperator {
    return { op: "gt", target, value };
  }

  static isGreaterThanOrEqualTo(
    target: WhereOperationTarget,
    value: ComparableValue,
  ): WhereOperator {
    return { op: "gte", target, value };
  }

  static isLessThan(
    target: WhereOperationTarget,
    value: ComparableValue,
  ): WhereOperator {
    return { op: "lt", target, value };
  }

  static isLessThanOrEqualTo(
    target: WhereOperationTarget,
    value: ComparableValue,
  ): WhereOperator {
    return { op: "lte", target, value };
  }

  static isBetween(
    target: WhereOperationTarget,
    min: ComparableValue,
    max: ComparableValue,
  ): WhereOperator {
    return { op: "between", target, min, max };
  }

  static isIn(
    target: WhereOperationTarget,
    values: JsonValue[],
  ): WhereOperator {
    return { op: "in", target, values };
  }

  static isLike(target: WhereOperationTarget, pattern: string): WhereOperator {
    return { op: "like", target, pattern };
  }

  static isNull(target: WhereOperationTarget): WhereOperator {
    return { op: "isNull", target };
  }

  static isNotNull(target: WhereOperationTarget): WhereOperator {
    return { op: "isNotNull", target };
  }
}
