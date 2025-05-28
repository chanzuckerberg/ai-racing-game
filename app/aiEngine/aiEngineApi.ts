import {GetPart} from '../utils/miscUtils';
import {JsonObject, JsonValue} from '../utils/typeUtils';
import {AiEnvironmentSet} from './aiEnvironment';
import {AiTrainingMetrics, AiModelMetrics} from './aiMetrics';

/**
 * An AI engine that provides an implementation for ML models
 * and a way to train them.
 */
export type AiEngineApi<Ai extends AiParts<Ai>> = Readonly<
  {
    createTrainer: GenericEngineBuilder<Ai>;
    createModelFromJson: GenericModelBuilder<Ai>;
  } & AiEngineInfo
>;

// The `SubType extends AiParts<SubType>` technique allows accurately
// typed properties such as `trainer: () => AiTrainer<SubType>`.
// The use of functions for types is also intentional to work better
// with Typescript's type system.
export type AiParts<SubType extends AiParts<SubType>> = {
  trainer: () => AiTrainer<SubType>;
  model: () => AiModel;
};

export type AiEngineInfo = {
  name: string;
  shortName: string;
  description: string;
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

export interface AiTrainer<Ai extends AiParts<Ai>> {
  /**
   * Release any resources being held by this engine instance.
   */
  release(): Promise<void>;
  /**
   * Set the list of environments (i.e. scenarios) that the models
   * will be trained on. Updating the environments likely impacts the
   * measure of fitness, and if so, it is advised to call
   * {@link resetFitness} afterwards.
   */
  setEnvironment(environmentSet: AiEnvironmentSet): void;
  /**
   * The number of times evolve has been called.
   */
  getIteration(): number;
  /**
   * The set model variations being trained.
   */
  getPopulation(): readonly GetPart<Ai, 'model'>[];
  /**
   * Produce a new population of models by modifying the current ones.
   * The caller should set the fitness on the models in the population
   * before calling this.
   *
   * @param heat how much to scale the changes made to the models
   * @returns the resulting fitness of each model if available
   */
  evolve(heat?: number): Promise<Record<string, number> | null>;
  /**
   * Reset the fitness and any related data for all models.
   */
  resetFitness(): void;
  /**
   * Get the best models (based on fitness and possibly other
   * criteria depending on implementation). For some engines
   * this could be the entire population.
   */
  getBestModels(): readonly GetPart<Ai, 'model'>[];
  /**
   * Get information about the engine state.
   */
  getMetrics(): AiTrainingMetrics;
  /**
   * Get information about a model's state.
   */
  getModelMetrics(model: GetPart<Ai, 'model'>): AiModelMetrics;
  /**
   * Add a model to the population.
   */
  addModel(model: GetPart<Ai, 'model'>): void;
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
   * Get the size of the model. For example, could be the number of
   * nodes plus the number of connections in a neural network.
   */
  getSize(): number;
  /**
   * Return a deep copy of the model.
   */
  clone(): Promise<AiModel>;
  /**
   * Return a copy of the model that produces the same outputs for any
   * given inputs, but has been cleaned up to remove unnecessary
   * structure or data (e.g. unused nodes or connections in a neural
   * network). Depending on implementation, this could be the same
   * as `clone`.
   */
  cleanClone(): Promise<AiModel>;
  /**
   * Get a short unique identifier for the model.
   */
  getId(): string;
  /**
   * Change the unique identifier for the model. This can be useful
   * if, for example, you want to load multiple copies of the same
   * model into the same trainer, and adding them with the same
   * identifier could cause issues.
   */
  setId(id: string): void;
  /**
   * Export the model to a JSON structure that can be imported via the
   * engine's `createModelFromJson` function.
   */
  toJson(): Promise<JsonValue>;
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

export type GenericEngineBuilder<Ai extends AiParts<Ai>> = (
  environmentSet: AiEnvironmentSet,
  config: {
    inputSize: number;
    modelMetadata?: JsonObject | undefined;
  },
) => GetPart<Ai, 'trainer'>;

export type GenericModelBuilder<Ai extends AiParts<Ai>> = (
  jsonData: unknown,
) => Promise<GetPart<Ai, 'model'>>;
