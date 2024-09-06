export type JsonScalar = string | number | boolean | null;
export type JsonArray = JsonValue[];
export type JsonObject = {[key in string]?: JsonValue};
export type JsonValue = JsonScalar | JsonArray | JsonObject;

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

export function nullThrows<T>(obj: T | null | undefined): T {
  if (obj != null) {
    return obj;
  }
  throw new Error('Unexpected nullish!');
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

export function test(x: string | number | (string | boolean)[]) {
  const y = assertArray(x);
  return y;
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
): obj is T & {[k in K]: NonNullable<T[K]>} {
  return obj[key] != null;
}

export function recordFromKeys<T extends string, R>(
  keys: readonly T[],
  valueFn: (key: T) => R,
) {
  return Object.fromEntries(keys.map((k) => [k, valueFn(k)])) as Record<T, R>;
}

export function shallowCopy<T>(obj: T): T {
  if (Array.isArray(obj)) {
    return [...obj] as T;
  }
  if (isObject(obj)) {
    return {...obj};
  }
  return obj;
}

export function copyViaJson<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj));
}

export function pluckFromArray<T>(array: T[], index: number): T | undefined {
  if (array.length === 0) {
    return undefined;
  } else if (index === array.length - 1) {
    return array.pop();
  } else {
    const extracted = array[index];
    array[index] = array.pop() as T;
    return extracted;
  }
}

export function generateId() {
  return Math.random().toString(36).slice(2, 11);
}

export function invariant(condition: unknown, message?: string) {
  if (!condition) {
    throw new Error(message ?? 'Invariant failed!');
  }
}

export function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}
