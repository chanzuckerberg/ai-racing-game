import {AiEngineApi, GenericAiEngineTypes} from '../aiEngineApi';
import {
  createEngine,
  createModelFromJson,
  DEFAULT_GENETIC_CONFIG,
  ENGINE_METRIC_KEYS,
  MODEL_METRIC_KEYS,
} from './bespokeAi/geneticAlgorithm';

/**
 * AI implementation using the "Bespoke" engine, which is written
 * entirely in Typescript that can run in the browser. It was created
 * specifically for this project but is a general-purpose genetic
 * algorithm and neural network.
 */
export const aiEngineModule = {
  name: 'Bespoke AI',
  createEngine: createEngine,
  createModelFromJson: createModelFromJson,
  engineMetricKeys: ENGINE_METRIC_KEYS,
  modelMetricKeys: MODEL_METRIC_KEYS,
  defaultConfig: DEFAULT_GENETIC_CONFIG,
} satisfies AiEngineApi;

export type AiEngineTypes = GenericAiEngineTypes<typeof aiEngineModule>;
