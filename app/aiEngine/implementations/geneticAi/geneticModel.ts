import {generateId, omitUndefined} from '../../../utils/miscUtils';
import type {JsonObject} from '../../../utils/typeUtils';
import {
  assertString,
  assertRecord,
  assertArray,
} from '../../../utils/typeUtils';
import type {AiModel, AiModelBuilder} from '../../aiEngineApi';
import type {GeneticAiParts} from '../geneticAiEngine';
import type {BespokeNeuralNetworkConfig} from './neuralNetwork';
import {BespokeNeuralNetwork} from './neuralNetwork';

export class BespokeModel implements AiModel {
  id: string;
  private metadata: JsonObject | undefined;
  private fitness: number | undefined;
  peakFitness: number | undefined;
  peakGeneration: number;
  species: number = -1;
  distance: number = -1;

  constructor(
    public network: BespokeNeuralNetwork,
    public birthGeneration: number,
    public actionValueRanges: {min: number; max: number}[],
  ) {
    this.id = generateId();
    this.peakGeneration = this.birthGeneration;
  }

  async apply(inputs: number[]) {
    const rawOutputs = this.network.calculateOutputs(inputs);
    return rawOutputs.map(
      (output, index) =>
        output *
          (this.actionValueRanges[index].max -
            this.actionValueRanges[index].min) +
        this.actionValueRanges[index].min,
    );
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

  setFitness(fitness: number | undefined) {
    this.fitness = fitness;
  }

  getSize() {
    return this.network.getNodeCount() + this.network.getConnectionCount();
  }

  async clone() {
    const newModel = new BespokeModel(
      this.network.clone(),
      this.birthGeneration,
      this.actionValueRanges,
    );
    // A clone inherits its parent's stagnation.
    newModel.peakGeneration = this.peakGeneration;
    newModel.peakFitness = this.peakFitness;
    newModel.setMetadata(this.getMetadata());
    newModel.network.compact();
    return newModel;
  }

  async cleanClone() {
    const newModel = await this.clone();
    newModel.network.scrub();
    return newModel;
  }

  async toJson() {
    return omitUndefined({
      id: this.id,
      metadata: this.metadata,
      actionValueRanges: this.actionValueRanges,
      network: this.network.toJson(),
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

export const createModelFromJson: AiModelBuilder<GeneticAiParts> = async (
  jsonData,
) => {
  const jsonObject = jsonData as JsonObject;
  const id = assertString(jsonObject.id);
  const metadata = assertRecord(jsonObject.metadata);
  // @ts-expect-error Checking the exact structure of the object it
  // too messy unless we depend on something like Zod.
  const network = assertRecord(
    jsonObject.network,
  ) as BespokeNeuralNetworkConfig;
  const actionValueRanges = assertArray(jsonObject.actionValueRanges) as {
    min: number;
    max: number;
  }[];

  const model = new BespokeModel(
    new BespokeNeuralNetwork(network),
    0,
    actionValueRanges,
  );
  model.id = id;
  model.setMetadata(metadata);
  return model;
};
