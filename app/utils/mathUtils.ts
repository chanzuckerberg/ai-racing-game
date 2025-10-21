import {assertNumber, assertRecord} from './typeUtils';

export type Vec2d = {x: number; y: number};

export function vec2dFromJson(data: unknown): Vec2d {
  const obj = assertRecord(data);
  return {x: assertNumber(obj.x), y: assertNumber(obj.y)};
}

export function indexToCoord(i: number, width: number): Vec2d {
  return {x: i % width, y: Math.floor(i / width)};
}

export function coordToIndex(coord: Vec2d, width: number): number {
  return coord.y * width + coord.x;
}

export function floorCoord(coord: Vec2d) {
  return {x: Math.floor(coord.x), y: Math.floor(coord.y)};
}

export function mirrorX<T>(array: T[], width: number): T[] {
  return array.map((_value, i) => {
    const coord = indexToCoord(i, width);
    return array[coordToIndex({x: width - 1 - coord.x, y: coord.y}, width)];
  });
}

export function mirrorY<T>(array: T[], width: number): T[] {
  return array.map((_value, i) => {
    const coord = indexToCoord(i, width);
    return array[coordToIndex({x: coord.x, y: width - 1 - coord.y}, width)];
  });
}

export function rotateVector(v: Vec2d, radians: number): Vec2d {
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return {
    x: v.x * cos - v.y * sin,
    y: v.x * sin + v.y * cos,
  };
}

export function rotateVectorByQuarterTurns(v: Vec2d, quarterTurns: number) {
  switch (normalizeModulo(quarterTurns, 4)) {
    case 0:
      return v;
    case 1:
      return {x: -v.y, y: v.x};
    case 2:
      return {x: -v.x, y: -v.y};
    case 3:
      return {x: v.y, y: -v.x};
  }
  throw new Error('Unexpected quarterTurns value ' + quarterTurns);
}

export function normalizeModulo(value: number, modulo: number) {
  return ((value % modulo) + modulo) % modulo;
}

export function vectorLength(c: Vec2d): number {
  return Math.sqrt(c.x * c.x + c.y * c.y);
}

export function degreesToRadians(degrees: number) {
  return (degrees / 360) * 2 * Math.PI;
}

export function radiansToDegrees(radians: number) {
  return (radians * 360) / (2 * Math.PI);
}

export function radiansToVector(radians: number): Vec2d {
  return {x: Math.cos(radians), y: Math.sin(radians)};
}

export function vectorToRadians(c: Vec2d) {
  return Math.atan2(c.y, c.x);
}

export function sigmoid(z: number) {
  return 1 / (1 + Math.exp(-z));
}

export function fastSigmoid(z: number) {
  return z / (2 * (1 + Math.abs(z))) + 0.5;
}

export function relu(z: number) {
  return Math.max(0, z);
}

export function scaleInfToOne(z: number) {
  return z / (1 + Math.abs(z));
}

export function scaleOneToInf(z: number) {
  return z / (1 - Math.abs(z));
}

export function scaleRate(rate: number, scale: number) {
  return scaleInfToOne(scaleOneToInf(rate) * scale);
}

/**
 * Generate a random whole number such that repeated calls to this
 * function will produce values with the given average, which can
 * be a fractional value and can even be less than 1.
 */
export function randomInteger(average: number) {
  const range = 2 * average;
  const i = Math.floor(range);
  const f = range - i;
  const p = (f * (i + 1)) / (i + 2 - f);
  return Math.floor(Math.random() * (i + 1 + p));
}
