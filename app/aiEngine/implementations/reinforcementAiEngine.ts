import {AiEngineApi} from '../aiEngineApi';
import {
  createTrainer,
  createModelFromJson,
  DEFAULT_REINFORCEMENT_CONFIG,
  ENGINE_METRIC_KEYS,
  MODEL_METRIC_KEYS,
  ReinforcementAiTrainer,
  ReinforcementModel,
} from './reinforcementAi/reinforcementLearning';

/**
 * AI implementation using a reinforcement learning engine. This is
 * written in Typescript and uses TensorFlow.js, which can run in the
 * browser.
 */
export const reinforcementAiEngineModule = {
  name: 'Reinforcement AI',
  shortName: 'reinforce',
  description: 'Reinforcement learning AI engine using Tensorflow models.',
  createTrainer,
  createModelFromJson,
  engineMetricKeys: ENGINE_METRIC_KEYS,
  modelMetricKeys: MODEL_METRIC_KEYS,
  defaultConfig: DEFAULT_REINFORCEMENT_CONFIG,
} satisfies AiEngineApi<ReinforcementAiParts>;

export type ReinforcementAiParts = {
  trainer: () => ReinforcementAiTrainer;
  model: () => ReinforcementModel;
};
