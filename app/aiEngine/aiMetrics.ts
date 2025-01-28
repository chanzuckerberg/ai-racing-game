export const BASE_ENGINE_METRIC_KEYS = ['iter', 'pop'] as const;
export type AiTrainingMetrics = {
  iter: MetricValue<number>;
  pop: MetricValue<number>;
  [string: string]: MetricValue;
};

export const BASE_MODEL_METRIC_KEYS = ['fit', 'size'] as const;
export type AiModelMetrics = {
  size: MetricValue<number>;
  [string: string]: MetricValue;
};

export type MetricValue<T = unknown> = {value: T; string: string};

export function stringToMetricValue(value: string): MetricValue<string> {
  return {value, string: value};
}

export function numberToMetricValue(value: number): MetricValue<number> {
  return {value, string: value.toString()};
}

export function numberToFixedMetricValue(
  value: number,
  fractionDigits: number,
): MetricValue<number> {
  return {value, string: value.toFixed(fractionDigits)};
}
