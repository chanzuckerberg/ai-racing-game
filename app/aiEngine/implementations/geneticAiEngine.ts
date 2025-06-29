import type {AiEngineApi} from '../aiEngineApi';
import {
  createTrainer,
  DEFAULT_GENETIC_CONFIG,
  ENGINE_METRIC_KEYS,
  GeneticAiTrainer,
  MODEL_METRIC_KEYS,
} from './geneticAi/geneticAlgorithm';
import {BespokeModel, createModelFromJson} from './geneticAi/geneticModel';

/**
 * AI implementation using a bespoke engine, which is written
 * entirely in Typescript that can run in the browser. It was created
 * specifically for this project but is a general-purpose genetic
 * algorithm and neural network.
 */
export const geneticAiEngineModule = {
  name: 'Genetic AI',
  shortName: 'genetic',
  description:
    'Genetic algorithm AI engine using bespoke neural network models.',
  createTrainer,
  createModelFromJson,
  engineMetricKeys: ENGINE_METRIC_KEYS,
  modelMetricKeys: MODEL_METRIC_KEYS,
  defaultConfig: DEFAULT_GENETIC_CONFIG,
} as const satisfies AiEngineApi<GeneticAiParts>;

export type GeneticAiParts = {
  trainer: () => GeneticAiTrainer;
  model: () => BespokeModel;
};
