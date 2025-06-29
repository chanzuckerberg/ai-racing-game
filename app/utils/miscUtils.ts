import type {ExpandOneLevel} from './typeUtils';
import {isObject} from './typeUtils';

export type Timeout = ReturnType<typeof setTimeout>;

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

let breathTimer = 0;
/**
 * If more than 100 ms has passed, yield control back to the event loop.
 * This is useful to keep the UI responsive during long-running tasks.
 *
 * @see https://stackoverflow.com/a/57978580
 */
export async function breathe() {
  if (performance.now() - breathTimer > 100) {
    await sleep(0);
    breathTimer = performance.now();
  }
}

/**
 * Returns a copy of the object with all undefined values removed.
 * This is useful since Javascript spread syntax treats undefined
 * as a value that can overwrite existing values, even though what
 * we may really want is for undefined values to be treated as
 * absent.
 *
 * Example with default behavior:
 * ```ts
 *   const obj = {a: 1, b: undefined};
 *   const obj2 = {b: 2, ...obj}; // {a: 1, b: undefined}
 * ```
 *
 * Example using this function:
 * ```ts
 *   const obj = {a: 1, b: undefined};
 *   const obj2 = {b: 2, ...omitUndefined(obj)}; // {a: 1, b: 2}
 * ```
 *
 * @param obj the object to remove undefined values from
 * @returns the object with all undefined values removed
 */
export function omitUndefined<T extends Record<PropertyKey, unknown>>(obj: T) {
  return Object.fromEntries(
    Object.entries(obj).filter(([, v]) => v !== undefined),
  ) as {[k in keyof T]: Exclude<T[k], undefined>};
}

export function pretty(obj: unknown, space: number | string | null = 2) {
  return JSON.stringify(obj, null, space ?? undefined);
}

/**
 * When using the Parts pattern to parameterize a type, this
 * utility type can be used to get the type of a specific part.
 *
 * @see GameEngineApi as an example.
 */
export type GetPart<
  Parts extends Record<string, () => unknown>,
  Name extends keyof Parts,
> = ExpandOneLevel<ReturnType<Parts[Name]>>;

export function isInList<T>(value: unknown, list: readonly T[]): value is T {
  // @ts-expect-error `includes` requires a type match, but the
  // point is that we want to find that out.
  return list.includes(value);
}
