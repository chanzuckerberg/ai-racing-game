import {scaleRate} from '../../../utils/mathUtils';
import {breathe, pretty} from '../../../utils/miscUtils';
import type {JsonObject} from '../../../utils/typeUtils';
import {isNumber, nullThrows} from '../../../utils/typeUtils';
import {Memory} from '../../../utils/sampleMemory';
import type {AiTrainer, AiTrainerBuilder} from '../../aiEngineApi';
import {
  numberToFixedMetricValue,
  numberToMetricValue,
  BASE_ENGINE_METRIC_KEYS,
} from '../../aiMetrics';
import type {AiEnvironmentSet, AiEnvironment} from '../../aiEnvironment';
import * as tf from '@tensorflow/tfjs';
import type {ReinforcementAiParts} from '../reinforcementAiEngine';
import {ReinforcementModel, chooseActionFromLogits} from './reinforcementModel';

export type ReinforcementConfig = {
  /**
   * The initial size of each hidden layer.
   */
  hiddenLayerSizes: readonly number[] | null;
  numModels: number;
  weightedSelectionHeat: number;
  /** (max epsilon) */
  startingExplorationRate: number;
  /** (min epsilon) */
  targetExplorationRate: number;
  /** (lambda) */
  explorationDecay: number;
  batchSize: number;
  batchesPerIteration: number;
  memorySize: number;
  discountRate: number;
  learningRate: number;
  /**
   * Metadata to attach to each model created by this engine. This
   * can be used to store additional information about the model
   * that is not part of the neural network itself.
   */
  modelMetadata?: JsonObject | undefined;
};

export const DEFAULT_REINFORCEMENT_CONFIG = {
  hiddenLayerSizes: [12, 12],
  numModels: 2,
  startingExplorationRate: 0.2,
  targetExplorationRate: 0.01,
  explorationDecay: 0.01,
  batchSize: 64,
  batchesPerIteration: 64,
  memorySize: 10000,
  discountRate: 0.99,
  learningRate: 0.001,
  weightedSelectionHeat: 1,
} as const;

export const ENGINE_METRIC_KEYS = BASE_ENGINE_METRIC_KEYS;

/**
 * The keys for model metrics returned by the engine.
 * - `size`: The total number of weights in the model.
 * - `reward`: The total reward received by the model across all
 *   provided training environments. This may vary due to randomness
 *   based on the exploration rate.
 * - `loss`: The loss of the model during training.
 */
export const MODEL_METRIC_KEYS = ['reward', 'loss', 'size'] as const;

export const createTrainer: AiTrainerBuilder<ReinforcementAiParts> = (
  aiEnvSet,
  config,
) => {
  return new ReinforcementAiTrainer(aiEnvSet, config);
};

// TODO: Something is preventing this algorithm from learning well.
// On a very simple game like "CartPole", it sometimes starts to
// learn, but before it gets very good, it collapses, and the score
// gets worse and worse. By comparison, the Genetic AI trainer
// masters CartPole almost instantly.
export class ReinforcementAiTrainer implements AiTrainer<ReinforcementAiParts> {
  private config: ReinforcementConfig;
  private iteration: number = 0;
  private population: ReinforcementModel[];
  private memory: Map<
    string,
    Memory<{
      /** When was the Q value for the taken action last generated. */
      activeGen: number;
      /** When were the Q values last generated for actions not taken. */
      passiveGen: number;
      state: number[];
      nextState: number[];
      qValues: number[];
      actionId: number;
      reward: number;
    }>
  >;

  constructor(
    private environmentSet: AiEnvironmentSet,
    config: Partial<ReinforcementConfig>,
  ) {
    this.config = {...DEFAULT_REINFORCEMENT_CONFIG, ...config};
    this.memory = new Map();
    this.population = this.generatePopulation(this.config.numModels);
  }

  async release() {
    for (const model of this.population) {
      this.memory.get(model.getId())?.clear();
      model.network.dispose();
    }
    this.population = [];
  }

  setEnvironment(environmentSet: AiEnvironmentSet): void {
    this.environmentSet = environmentSet;
  }

  getIteration() {
    return this.iteration;
  }

  getPopulation() {
    return this.population;
  }

  getMetrics() {
    return {
      iter: numberToMetricValue(this.getIteration()),
      pop: numberToMetricValue(this.getPopulation().length),
    };
  }

  getModelMetrics(model: ReinforcementModel) {
    return {
      reward: numberToFixedMetricValue(model.totalReward, 2),
      loss: numberToFixedMetricValue(model.loss, 2),
      size: numberToMetricValue(model.getSize()),
    };
  }

  getBestModels() {
    return this.getPopulation();
  }

  addModel(model: ReinforcementModel): void {
    model.network.compile({
      optimizer: tf.train.adam(this.config.learningRate),
      loss: 'meanSquaredError',
    });
    this.population.push(model);
  }

  resetFitness() {}

  async evolve(heat: number = 1) {
    console.log('TensorFlow Memory:', pretty(tf.memory()));
    this.iteration += 1;

    const explorationRate =
      this.config.targetExplorationRate +
      (this.config.startingExplorationRate -
        this.config.targetExplorationRate) *
        Math.exp(-this.config.explorationDecay * this.iteration);
    const scaledExplorationRate = scaleRate(explorationRate, heat);

    for (const model of this.population) {
      const getQsa = (env: AiEnvironment) => {
        const state = env.getVisibleState(model.getMetadata());
        const qValuesTensor = tf.tidy(() =>
          model.predict(tf.tensor2d([state])),
        );
        const qValues = qValuesTensor.arraySync()[0];
        return {state, qValues, qValuesTensor};
      };
      const modelMemory = this.produceMemory(model.getId());
      const envSet = nullThrows(this.environmentSet);
      envSet.reset();
      const actions = envSet.getActions(model.getMetadata());
      model.totalReward = 0;
      let env: AiEnvironment | null;
      while ((env = envSet.next())) {
        await breathe();
        let {state, qValues, qValuesTensor} = getQsa(env);
        let lastState = state;
        let lastQValuesTensor = qValuesTensor;
        let lastQValues = qValues;
        let done = false;
        while (!done) {
          const actionId =
            Math.random() < scaledExplorationRate
              ? Math.floor(Math.random() * actions.length)
              : chooseActionFromLogits(
                  lastQValuesTensor,
                  this.config.weightedSelectionHeat * heat,
                );
          lastQValuesTensor.dispose();
          const actionComponents = actions[actionId];
          const stepResult = await env.step(
            actionComponents,
            model.getMetadata(),
          );
          const reward = stepResult.reward;
          done = stepResult.done;
          model.totalReward += reward;
          ({state, qValues, qValuesTensor} = getQsa(env));
          // Set what is hopefully a more accurate Q value for the
          // action taken in the previous state by combining the
          // actual step reward with the remaining predicted max Q
          // value. This improved Q value will be used as a target
          // value for training the model.
          //
          // This is called Q-learning, and it is considered an
          // "off-policy" learning algorithm because the remaining
          // Q value used in the formula below is the max (greedy)
          // even though the actual action the agent takes is not
          // necessarily the greedy action due to exploration.
          lastQValues[actionId] =
            reward + this.config.discountRate * Math.max(...qValues);

          modelMemory.addSample({
            activeGen: this.iteration,
            passiveGen: this.iteration,
            state: lastState,
            qValues: lastQValues,
            nextState: state,
            actionId,
            reward,
          });

          lastState = state;
          lastQValuesTensor = qValuesTensor;
          lastQValues = qValues;
        }
        lastQValuesTensor.dispose();
      }
    }
    for (let i = 0; i < this.config.batchesPerIteration; i++) {
      await this.replay(heat);
    }
    return null;
  }

  private produceMemory(modelId: string) {
    if (!this.memory.has(modelId)) {
      this.memory.set(modelId, new Memory(this.config.memorySize));
    }
    return nullThrows(this.memory.get(modelId));
  }

  private async replay(heat: number) {
    for (const model of this.population) {
      await breathe();

      const modelMemory = this.produceMemory(model.getId());
      const envSet = nullThrows(this.environmentSet);
      const actions = envSet.getActions(model.getMetadata());
      const batch = modelMemory.sample(this.config.batchSize);

      const x = batch.map(({state}) => state);
      const y = batch.map((sample) => {
        // Accourding to research, always updating Q value targets to
        // reflect the current state of the model can lead to problems
        // in training. However, training against values that are very
        // old could push the model towards an earlier, less trained
        // state. I haven't figured out what the right balance is. The
        // code below allows it to be configured by properties in the
        // model metadata.
        //
        // The default if the properties are not specified is to never
        // update the Q values, but depending on the memory size, older
        // values will eventually be forgotten anyway.
        //
        // TODO: Give an option to explicitly remove values from memory
        // that are older than a certain number of iterations.

        const updatePassiveQValues = model.getMetadata()?.updatePassiveQValues;
        const updateActiveQValues = model.getMetadata()?.updateActiveQValues;

        // Update Q values for the actions not taken if more iterations
        // have passed than specified by the `updatePassiveQValues`
        // property in the model metadata.
        if (
          isNumber(updatePassiveQValues) &&
          this.iteration - sample.passiveGen > updatePassiveQValues
        ) {
          const activeQValue = sample.qValues[sample.actionId];
          const qValuesTensor = tf.tidy(() =>
            model.predict(tf.tensor2d([sample.state])),
          );
          sample.qValues = qValuesTensor.arraySync()[0];
          sample.qValues[sample.actionId] = activeQValue;
          sample.passiveGen = this.iteration;
        }

        // Update the Q value for the taken action if more iterations
        // have passed than specified by the `updateActiveQValues`
        // property in the model metadata.
        if (
          isNumber(updateActiveQValues) &&
          this.iteration - sample.activeGen > updateActiveQValues
        ) {
          const nextQValuesTensor = tf.tidy(() =>
            model.predict(tf.tensor2d([sample.nextState])),
          );
          sample.qValues[sample.actionId] =
            sample.reward +
            this.config.discountRate *
              Math.max(...nextQValuesTensor.arraySync()[0]);
          sample.activeGen = this.iteration;
        }

        // if (index === 0) {
        //   console.log(
        //     'JBDB-updateQValues',
        //     shouldUpdate,
        //     'MODEL:',
        //     model.getId(),
        //     'ACTION:',
        //     actionId,
        //     '\n  OLD:',
        //     qValues,
        //     '\n  MEW:',
        //     updatedQValues,
        //   );
        // }

        return sample.qValues;
      });

      // Put the batch into tensors.
      const xTensor = tf.tensor2d(x, [x.length, model.getInputSize()]);
      const yTensor = tf.tensor2d(y, [y.length, actions.length]);

      // In case it's useful for debugging, here reference code
      // for inspecting the weights.
      //
      // const weightsString =
      //   '\niter:' +
      //   this.getIteration() +
      //   ' model:' +
      //   m +
      //   model.network.layers
      //     .map((layer, l) => {
      //       return (
      //         '\n  layer:' +
      //         l +
      //         layer
      //           .getWeights()
      //           .map((weight, w) => {
      //             return (
      //               '\n    weight:' + w + JSON.stringify(weight.arraySync())
      //             );
      //           })
      //           .join('')
      //       );
      //     })
      //     .join('');

      if (model.network.optimizer instanceof tf.SGDOptimizer) {
        model.network.optimizer.setLearningRate(
          this.config.learningRate * heat,
        );
      }
      // Learn the Q(s,a) values given associated discounted rewards
      const h = await model.network.fit(xTensor, yTensor, {
        batchSize: this.config.batchSize,
        epochs: 1,
      });

      xTensor.dispose();
      yTensor.dispose();
      const loss = h.history.loss[0];
      let lossNumber: number;
      if (isNumber(loss)) {
        lossNumber = loss;
      } else {
        lossNumber = loss.dataSync()[0];
        loss.dispose();
      }
      model.loss = lossNumber;
    }
  }

  private generatePopulation(populationSize: number) {
    return Array.from({length: populationSize}, () => this.createNewModel());
  }

  private createNewModel() {
    const hiddenLayerSizes = this.config.hiddenLayerSizes ?? [];
    const actions = nullThrows(this.environmentSet).getActions(
      this.config.modelMetadata,
    );
    const inputSize = nullThrows(this.environmentSet).getVisibleStateSize(
      this.config.modelMetadata,
    );

    const network = tf.sequential();
    hiddenLayerSizes.forEach((hiddenLayerSize, i) => {
      network.add(
        tf.layers.dense({
          units: hiddenLayerSize,
          activation: 'relu',
          useBias: true,
          kernelInitializer: 'glorotNormal',
          // `inputShape` is required only for the first layer.
          inputShape: i === 0 ? [inputSize] : undefined,
        }),
      );
    });
    network.add(
      tf.layers.dense({
        units: actions.length,
        // useBias seems to default to true anyway, but to be sure...
        useBias: true,
        kernelInitializer: 'glorotNormal',
        inputShape: hiddenLayerSizes.length === 0 ? [inputSize] : undefined,
      }),
    );
    network.summary();
    network.compile({
      optimizer: tf.train.sgd(this.config.learningRate),
      loss: 'meanSquaredError',
    });

    const model = new ReinforcementModel(network, actions);
    model.setMetadata(this.config.modelMetadata);

    return model;
  }
}
