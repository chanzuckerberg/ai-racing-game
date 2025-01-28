export type JsonScalar = string | number | boolean | null;
export type JsonArray = JsonValue[];
export type ReadonlyJsonArray = readonly JsonValue[];
export type JsonObject = {
  [key in string]: JsonValue;
};
export type JsonValue = JsonScalar | JsonArray | ReadonlyJsonArray | JsonObject;

// Expands object types one level deep.
// See https://stackoverflow.com/a/57683652
export type ExpandOneLevel<T> = T extends object
  ? T extends infer O
    ? {
        [K in keyof O]: O[K];
      }
    : never
  : T;

export function notNullish<T>(value: T | null | undefined): value is T {
  return value != null;
}

export function isObject(value: unknown): value is object {
  return value != null && typeof value === 'object';
}

export function isString(value: unknown): value is string {
  return typeof value === 'string';
}

export function isNumber(value: unknown): value is number {
  return typeof value === 'number';
}

export function isBoolean(value: unknown): value is boolean {
  return typeof value === 'boolean';
}

export function isJsonScalar(value: unknown): value is JsonScalar {
  return (
    isString(value) || isNumber(value) || isBoolean(value) || value === null
  );
}

export function isJsonArray(value: unknown): value is JsonArray {
  if (!Array.isArray(value)) {
    return false;
  }
  return value.every(isJsonValue);
}

export function isJsonObject(value: unknown): value is JsonObject {
  if (!isObject(value)) {
    return false;
  }
  return Object.values(value).every(isJsonValue);
}

export function isJsonValue(value: unknown): value is JsonValue {
  return isJsonScalar(value) || isJsonArray(value) || isJsonObject(value);
}

export function nullThrows<T>(
  obj: T | null | undefined,
  message = 'Unexpected nullish!',
): T {
  if (obj != null) {
    return obj;
  }
  throw new Error(message);
}

export function assertObject(value: unknown, message = 'Expected object.') {
  if (!isObject(value)) {
    throw new Error(message);
  }
  return value;
}

export function assertRecord<T>(
  value: T,
  message = 'Expected object.',
): T extends Record<string, unknown>
  ? T
  : Record<string, unknown> extends T
  ? Record<string, unknown>
  : never {
  if (!isObject(value)) {
    throw new Error(message);
  }
  // @ts-expect-error Every object is technically a record.
  return value;
}

export function assertJsonObject<T>(
  value: T,
  message = 'Expected json object.',
): T extends JsonObject ? T : JsonObject extends T ? JsonObject : never {
  if (!isJsonObject(value)) {
    throw new Error(message);
  }
  // @ts-expect-error Typescript doesn't understand the implication of the above checks.
  return value;
}

export function assertArray<T>(
  value: T,
  message = 'Expected array.',
): T extends unknown[] ? T : unknown[] extends T ? unknown[] : never {
  if (!Array.isArray(value)) {
    throw new Error(message);
  }
  // @ts-expect-error Array.isArray() doesn't filter the type.
  return value;
}

export function assertBoolean(value: unknown, message = 'Expected boolean.') {
  if (!isBoolean(value)) {
    throw new Error(message);
  }
  return value;
}

export function assertString(value: unknown, message = 'Expected string.') {
  if (!isString(value)) {
    throw new Error(message);
  }
  return value;
}

export function assertKnownString<T extends Set<string>>(
  value: unknown,
  knownStrings: T,
): Parameters<T['add']>[0] {
  if (!isString(value) || !knownStrings.has(value)) {
    throw new Error(
      `Unknown string "${value}" is not in ${[...knownStrings.values()]}.`,
    );
  }
  return value;
}

export function assertNumberType(
  value: unknown,
  message = 'Expected number type.',
) {
  if (!isNumber(value)) {
    throw new Error(message);
  }
  return value;
}

export function assertNumber(value: unknown, message = 'Expected number.') {
  if (!isNumber(value) || isNaN(value)) {
    throw new Error(message);
  }
  return value;
}

export function assertParseFloat(
  value: unknown,
  message = 'Expected parsable float.',
) {
  if (isNumber(value)) {
    return value;
  }
  if (!isString(value)) {
    throw new Error(message);
  }
  const num = parseFloat(value);
  if (isNaN(num)) {
    throw new Error(message);
  }
  return num;
}

export function propHasValue<T, K extends keyof T>(
  obj: T,
  key: K,
): obj is T & {[k in K]-?: NonNullable<T[K]>} {
  return obj[key] != null;
}
