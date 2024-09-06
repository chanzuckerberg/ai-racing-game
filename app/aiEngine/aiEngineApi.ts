import {JsonObject, JsonValue} from '../utils/miscUtils';

/**
 * An AI engine that provides an implementation for ML models
 * and a way to train them.
 */
export type AiEngineApi = {
  name: string;
  createEngine: GenericEngineBuilder<AiEngine>;
  createModelFromJson: GenericModelBuilder;
  /**
   * The list of fields that the engine metrics object will have.
   * Different implementations may provide different fields.
   */
  engineMetricKeys: readonly string[];
  /**
   * The list of fields that the model metrics object will have.
   * Different implementations may provide different fields.
   */
  modelMetricKeys: readonly string[];
  /**
   * The default configuration for the engine. A copy of this can be
   * modified and passed to `createEngine`.
   */
  defaultConfig: JsonObject;
};

export interface BaseAiEngine<Model extends AiModel> {
  /**
   * The number of times evolve has been called.
   */
  getIteration(): number;
  /**
   * The set model variations being trained.
   */
  getPopulation(): readonly Model[];
  /**
   * Produce a new population of models by modifying the current ones.
   * The caller should set the fitness on the models in the population
   * before calling this.
   *
   * @param heat how much to scale the changes made to the models
   */
  evolve(heat?: number): Promise<void>;
  /**
   * Reset the fitness and any related data for all models.
   */
  resetFitness(): void;
  /**
   * Get the best models (based on fitness and possibly other
   * criteria depending on implementation).
   */
  getBestModels(): readonly Model[];
  /**
   * Get information about the engine state.
   */
  getMetrics(): AiEngineMetrics;
  /**
   * Get information about a model's state.
   */
  getModelMetrics(model: Model): AiModelMetrics;
  /**
   * Add a model to the population.
   */
  addModel(model: Model): void;
  // TODO: Possibly allow some settings to be updated without
  // creating a new engine instance.
  //
  // updateConfig(config: JsonObject): void;
}

export interface AiModel {
  /**
   * Run the model on the given inputs to produce outputs.
   */
  apply(inputs: number[]): Promise<number[]>;
  /**
   * Set the fitness of the model. Fitness is a measure of how well
   * the model performs as determined by the caller.
   */
  setFitness(fitness: number): void;
  /**
   * Get the fitness that was set on the model. Returns -Infinity if
   * no fitness has been set.
   */
  getFitness(): number;
  /**
   * Get the size of the model. The may be the number of nodes plus
   * the number of connections in a neural network, for example.
   */
  getSize(): number;
  /**
   * Return a deep copy of the model.
   */
  clone(): AiModel;
  /**
   * Return a copy of the model that produces the same outputs for any
   * given inputs, but has been cleaned up to remove unnecessary
   * structure or data (e.g. unused nodes or connections in a neural
   * network). Depending on implementation, this could be the same
   * as `clone`.
   */
  cleanClone(): AiModel;
  /**
   * Get a short unique identifier for the model.
   */
  getId(): string;
  /**
   * Export the model to a JSON structure that can be imported via the
   * engine's `createModelFromJson` function.
   */
  toJson(): JsonValue;
  /**
   * Set metadata on the model. A copy of the metadata will be carried
   * over to modified versions of the model.
   */
  setMetadata(data: JsonObject): void;
  /**
   * Get the metadata associated with the model.
   */
  getMetadata(): JsonObject | undefined;
}

export type AiEngine = BaseAiEngine<AiModel>;

export type GenericEngineBuilder<T extends AiEngine> = (config: {
  inputSize: number;
  outputSize: number;
  modelMetadata?: JsonObject | undefined;
}) => T;

export type GenericModelBuilder<T extends AiModel = AiModel> = (
  jsonData: unknown,
) => T;

export type GenericAiEngineTypes<T extends AiEngineApi> = {
  engine: ReturnType<T['createEngine']>;
  model: ReturnType<T['createModelFromJson']>;
};

export const BASE_ENGINE_METRIC_KEYS = ['iter', 'pop'] as const;
export type AiEngineMetrics = {
  iter: MetricValue<number>;
  pop: MetricValue<number>;
  [string: string]: MetricValue;
};

export const BASE_MODEL_METRIC_KEYS = ['fit', 'size'] as const;
export type AiModelMetrics = {
  fit: MetricValue<number>;
  size: MetricValue<number>;
  [string: string]: MetricValue;
};

export type MetricValue<T = unknown> = {value: T; string: string};

export function numberToMetricValue(value: number): MetricValue<number> {
  return {value, string: value.toString()};
}

export function numberToFixedMetricValue(
  value: number,
  fractionDigits: number,
): MetricValue<number> {
  return {value, string: value.toFixed(fractionDigits)};
}
