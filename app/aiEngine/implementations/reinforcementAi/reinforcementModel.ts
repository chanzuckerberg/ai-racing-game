import * as tf from '@tensorflow/tfjs';
import {generateId, omitUndefined} from '../../../utils/miscUtils';
import type {JsonObject} from '../../../utils/typeUtils';
import {
  assertArray,
  assertRecord,
  assertString,
  nullThrows,
} from '../../../utils/typeUtils';
import type {AiModel, AiModelBuilder} from '../../aiEngineApi';
import type {ReinforcementAiParts} from '../reinforcementAiEngine';

export class ReinforcementModel implements AiModel {
  id: string;
  totalReward: number = 0;
  loss: number = -1;
  fitness: number | undefined;
  metadata: JsonObject | undefined;

  constructor(public network: tf.LayersModel, private actions: number[][]) {
    this.id = generateId();
  }

  predict(inputs: tf.Tensor2D) {
    return tf.tidy(() => this.network.predict(inputs)) as tf.Tensor2D;
  }

  chooseAction(inputs: number[], weightedSelectionHeat: number) {
    return tf.tidy(() => {
      const inputTensor = tf.tensor2d([inputs]);
      const logitTensor = this.network.predict(inputTensor) as tf.Tensor2D;
      return chooseActionFromLogits(logitTensor, weightedSelectionHeat);
    });
  }

  async apply(inputs: number[]) {
    const actionId = this.chooseAction(inputs, 0);
    return this.actions[actionId];
  }

  getId() {
    return this.id;
  }

  setId(id: string) {
    this.id = id;
  }

  getFitness() {
    return this.fitness ?? -Infinity;
  }

  setFitness(fitness: number) {
    this.fitness = fitness;
  }

  getSize() {
    return this.network.countParams();
  }

  async clone() {
    const newModel = new ReinforcementModel(
      await tf.models.modelFromJSON(await this.networkToJson()),
      this.actions,
    );
    newModel.setMetadata(this.getMetadata());
    return newModel;
  }

  cleanClone() {
    return this.clone();
  }

  async networkToJson() {
    const storageKey = 'mixai/' + this.id;
    await this.network.save('localstorage://' + storageKey);
    const json = tfLocalStorageToJson(storageKey);
    tfLocalStorageCleanup(storageKey);
    return json;
  }

  async toJson() {
    return omitUndefined({
      id: this.id,
      metadata: this.metadata,
      network: await this.networkToJson(),
      actions: this.actions,
    });
  }

  setMetadata(data: JsonObject | undefined) {
    this.metadata =
      data === undefined ? undefined : JSON.parse(JSON.stringify(data));
  }

  getMetadata() {
    return this.metadata;
  }
}

export const createModelFromJson: AiModelBuilder<ReinforcementAiParts> = async (
  jsonData,
) => {
  const jsonObject = jsonData as JsonObject;
  const id = assertString(jsonObject.id);
  const metadata = assertRecord(jsonObject.metadata);
  const network = assertRecord(jsonObject.network);
  const actions = assertArray(jsonObject.actions) as number[][];

  const storageKey = 'mixai/' + id;
  tfLocalStorageFromJson(storageKey, network);
  const tfNetwork = await tf.loadLayersModel('localstorage://' + storageKey);
  tfLocalStorageCleanup(storageKey);

  const model = new ReinforcementModel(tfNetwork, actions);
  model.id = id;
  model.setMetadata(metadata);
  return model;
};

export function chooseActionFromLogits(
  logitTensor: tf.Tensor2D,
  weightedSelectionHeat: number,
) {
  return tf.tidy(() => {
    // Deterministic selection
    if (weightedSelectionHeat <= 0) {
      // The following code can also be written as shown here, though
      // the current code is probably faster.
      //
      // const logits = logitTensor.arraySync()[0];
      // return logits.indexOf(Math.max(...logits));
      const maxArg = logitTensor.as1D().argMax();
      return maxArg.dataSync()[0];
    }
    // The code shown here is an alternative for calculating the
    // probabilities, but using softmax seems more standard.
    //
    // const sigmoid = tf.sigmoid(logitTensor);
    // const probabilityTensor = tf.div(sigmoid, tf.sum(sigmoid)) as tf.Tensor2D;
    const probabilityTensor = (
      tf.div(logitTensor, weightedSelectionHeat) as tf.Tensor2D
    ).softmax();

    // tf.multinomial() asks for a "1D array with unnormalized
    // log-probabilities".
    //
    // TODO: If it wants unnormalized probabilities, should we even
    // use softmax? We probably need something to ensure the values
    // are positive, but maybe they don't need to sum to 1.
    const logTensor = tf.log(probabilityTensor);
    return tf.multinomial(logTensor, 1, undefined, true).dataSync()[0];
  });
}

const tfModelStoragePrefix = 'tensorflowjs_models/';

function tfLocalStorageToJson(storageKey: string) {
  const json: Record<string, string> = {};
  const keyPrefix = tfModelStoragePrefix + storageKey + '/';
  for (let i = 0; i < localStorage.length; i++) {
    const key = nullThrows(localStorage.key(i));
    if (key.startsWith(keyPrefix)) {
      const keySuffix = key.substring(keyPrefix.length);
      const value = nullThrows(localStorage.getItem(key));
      json[keySuffix] = value;
    }
  }
  return json;
}

function tfLocalStorageCleanup(storageKey: string) {
  const keyPrefix = tfModelStoragePrefix + storageKey + '/';
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = nullThrows(localStorage.key(i));
    if (key.startsWith(keyPrefix)) {
      localStorage.removeItem(key);
    }
  }
}

function tfLocalStorageFromJson(storageKey: string, json: JsonObject) {
  const keyPrefix = tfModelStoragePrefix + storageKey + '/';
  for (const keySuffix in json) {
    const value = json[keySuffix];
    if (value != null) {
      localStorage.setItem(keyPrefix + keySuffix, value.toString());
    }
  }
}
