import {
  breathe,
  generateId,
  invariant,
  omitUndefined,
} from '../../../utils/miscUtils';
import {JsonObject} from '../../../utils/typeUtils';
import {
  assertArray,
  assertRecord,
  assertString,
  nullThrows,
} from '../../../utils/typeUtils';
import {randomInteger} from '../../../utils/mathUtils';
import {AiTrainer, GenericEngineBuilder, AiModel} from '../../aiEngineApi';
import {numberToMetricValue, BASE_ENGINE_METRIC_KEYS} from '../../aiMetrics';
import {AiEnvironmentSet} from '../../aiEnvironment';
import {
  BespokeNeuralNetwork,
  BespokeNeuralNetworkConfig,
} from './neuralNetwork';
import {GeneticAiParts} from '../geneticAiEngine';

/**
 * "Rates" represent probability. They are generally between 0 and 1, though
 * higher numbers can sometimes imply the action happening multiple times.
 *
 * "Factors" represent a scaling factor. They are generally non-negative.
 */
export type GeneticConfig = {
  inputSize: number;
  hiddenLayers: number;
  /**
   * The initial size of each hidden layer.
   */
  hiddenLayerSizes: number[] | null;
  /**
   * The rough initial portion of connections filled.
   */
  connectionDensity: number;
  /**
   * The target number of species. The range of variation that defines
   * a species will automatically adjust to try to result in this number
   * of species.
   */
  numSpecies: number;
  /**
   * The number of survivors (highest fitness) per species that will be
   * carried over to the next generation.
   */
  survivorsPerSpecies: number;
  /**
   * The number of children to create per survivor. Children are created
   * by mutating the survivor.
   */
  numChildren: number;
  /**
   * The number of models to create in the initial population.
   */
  numInitialModels: number | null;
  /**
   * The chance a child model will be scrubbed of unused nodes and
   * connections. Keeping these around for some time allows them to
   * come back into use later as the result of mutations.
   */
  scrubRate: number;
  /**
   * The average number of nodes added to the model when mutating.
   */
  addNodeRate: number;
  /**
   * The average number of connections added to the model when mutating.
   */
  addConnectionRate: number;
  /**
   * The chance each connection weight will be mutated.
   */
  mutateWeightRate: number;
  /**
   * The chance each node bias will be mutated.
   */
  mutateBiasRate: number;
  /**
   * The range of random increases/decreases when mutating a weight.
   */
  mutateWeightFactor: number;
  /**
   * The range of random increases/decreases when mutating a bias.
   */
  mutateBiasFactor: number;
  /**
   * The target number of hidden layer nodes in a model. This is used
   * to adjust the mutation rate for removing nodes.
   */
  targetNodeCnt: number | null;
  /**
   * The target number of connections in a model. This is used to
   * adjust the mutation rate for removing connections.
   */
  targetConnectionCnt: number | null;
  /**
   * The number of generations a species can be stagnant before it is
   * considered for removal. Higher ranked species get a multiplier on
   * top of this, and the highest ranked species is never removed.
   */
  stagnantAge: number;
  /**
   * The number of new models (not mutated from a parent) to add to
   * the population each generation.
   */
  newBloodPerGen: number;
  /**
   * The base heat to apply to the mutation process. This is multiplied
   * by the heat parameter passed to the evolve function. Higher heat
   * results in more and bigger mutations.
   */
  baseHeat: number;
  /**
   * Metadata to attach to each model created by this engine. This
   * can be used to store additional information about the model
   * that is not part of the neural network itself.
   */
  modelMetadata?: JsonObject | undefined;
};

export const DEFAULT_GENETIC_CONFIG = {
  hiddenLayers: 5,
  hiddenLayerSizes: null,
  connectionDensity: 1.0,
  numSpecies: 20,
  survivorsPerSpecies: 2,
  numChildren: 5,
  numInitialModels: null,
  scrubRate: 0.05,
  addNodeRate: 0.1,
  addConnectionRate: 0.2,
  mutateWeightRate: 0.1,
  mutateBiasRate: 0.1,
  mutateWeightFactor: 4,
  mutateBiasFactor: 4,
  targetNodeCnt: null,
  targetConnectionCnt: null,
  stagnantAge: 20,
  newBloodPerGen: 1,
  baseHeat: 1,
} as const;

export const ENGINE_METRIC_KEYS = [...BASE_ENGINE_METRIC_KEYS, 'spec'];

/**
 * The keys for model metrics returned by the engine.
 * - `spec`: The number of the species the model belongs to.
 * - `pop`: The number of models in this model's species.
 * - `size`: The total number of nodes and connections in the model.
 * - `age`: The number of generations since the model was created
 *   (whether from scratch or by cloning and mutating an existing model).
 * - `stag`: The number of generations since the model (or its ancestors)
 *   had an increase in fitness. This will normally be greater than or
 *   equal to `age` since models are only mutated at creation.
 */
export const MODEL_METRIC_KEYS = [
  'spec',
  'pop',
  'size',
  'age',
  'stag',
] as const;

export const createTrainer: GenericEngineBuilder<GeneticAiParts> = (config) => {
  return new GeneticAiTrainer(config);
};

export const createModelFromJson = async (jsonData: unknown) => {
  const jsonObject = jsonData as JsonObject;
  const id = assertString(jsonObject.id);
  const metadata = assertRecord(jsonObject.metadata);
  // @ts-expect-error Checking the exact structure of the object it
  // too messy unless we depend on something like Zod.
  const network = assertRecord(
    jsonObject.network,
  ) as BespokeNeuralNetworkConfig;
  const actionValueRanges = assertArray(jsonObject.actions) as {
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

export class GeneticAiTrainer implements AiTrainer<GeneticAiParts> {
  private config: GeneticConfig;
  private generation: number = 0;
  private population: BespokeModel[];
  private speciesList: {best: BespokeModel; size: number}[] = [];
  private similarityRange: number = -1;
  private environmentSet: AiEnvironmentSet | undefined;

  constructor(
    config: Partial<GeneticConfig> & Pick<GeneticConfig, 'inputSize'>,
  ) {
    this.config = {...DEFAULT_GENETIC_CONFIG, ...config};
    this.population = [];
  }

  async release() {}

  // TODO: Maybe make environmentSet part of the constructor config.
  // If the caller wants to update the set of environments, that can
  // be done within the given environmentSet instance.
  setEnvironment(environmentSet: AiEnvironmentSet): void {
    this.environmentSet = environmentSet;
    this.resetFitness();
  }

  getIteration() {
    return this.generation;
  }

  getPopulation() {
    return this.population;
  }

  getMetrics() {
    return {
      iter: numberToMetricValue(this.getIteration()),
      pop: numberToMetricValue(this.getPopulation().length),
      spec: numberToMetricValue(this.speciesList.length),
    };
  }

  getModelMetrics(model: BespokeModel) {
    return {
      spec: numberToMetricValue(model.species),
      pop: numberToMetricValue(this.speciesList[model.species]?.size ?? -1),
      size: numberToMetricValue(model.getSize()),
      age: numberToMetricValue(this.getIteration() - model.birthGeneration),
      stag: numberToMetricValue(this.getIteration() - model.peakGeneration),
    };
  }

  getBestModels() {
    return this.speciesList.map((species) => species.best);
  }

  addModel(model: BespokeModel): void {
    model.birthGeneration = this.generation;
    model.peakGeneration = this.generation;
    this.population.push(model);
  }

  resetFitness() {
    for (const model of this.population) {
      model.setFitness(undefined);
      model.peakFitness = undefined;
      model.peakGeneration = this.generation;
    }
  }

  async evolve(heat: number = 1) {
    const envSet = nullThrows(this.environmentSet);
    if (this.population.length === 0) {
      this.population = this.generatePopulation(
        this.config.numInitialModels ??
          this.config.numSpecies *
            this.config.survivorsPerSpecies *
            (this.config.numChildren + 1),
      );
    }
    for (const model of this.population) {
      // Let other things (e.g. UI updates) run every 100ms.
      await breathe();
      if (!Number.isFinite(model.getFitness())) {
        envSet.reset();
        let env;
        while ((env = envSet.next())) {
          const metadata = model.getMetadata();
          let done = false;
          while (!done) {
            const visibleState = env.getVisibleState(metadata);
            const actionValues = await model.apply(visibleState);
            done = (await env.step(actionValues, metadata)).done;
          }
          model.setFitness(envSet.getOverallScore());
        }
      }
    }
    const nextGeneration = [];
    // Use the fitness score on each model, which should have been
    // updated before calling `evolve`, to update each model's
    // stagnation info.
    this.trackStagnation();
    this.generation += 1;
    // Sort the population by fitness, highest to lowest.
    this.population.sort((a, b) => b.getFitness() - a.getFitness());
    // Create a copy of the population list to split into species.
    const remainingPopulation = [...this.population];
    this.speciesList = [];
    let speciesCounter = 0;
    while (remainingPopulation.length > 0) {
      // Get the next species population.
      const speciesPopulation = this.getSpeciesPopulation(
        remainingPopulation,
        // Adjust the similarity range based such that a higher ranked
        // species has a smaller range. This benefits higher ranked
        // species because it implies fewer models (fewer competitors)
        // in the species.
        0.5 + speciesCounter / this.config.numSpecies,
      );
      // Sort the species population by fitness, highest to lowest.
      speciesPopulation.sort((a, b) => this.compareFitness(b, a));
      // If the species has been stagnant for too long, remove it.
      // This really just looks at the current best model in the
      // species. The division of models into species can vary from
      // generation to generation.
      if (
        // How long the best model in the species has been stagnant.
        (this.generation - speciesPopulation[0].peakGeneration) *
          // A multiplier to benefit higher ranked species. This is
          // zero for the highest ranked species, meaning it will never
          // be removed.
          (speciesCounter / this.config.numSpecies) >
        this.config.stagnantAge
      ) {
        // If we just remove the species, we can get into a situation
        // where we lose diversity (if newBlood is zero), everything
        // stagnates, and the number of species collapses. To prevent
        // this, add some new models.
        for (let r = 0; r < this.config.survivorsPerSpecies; r++) {
          nextGeneration.push(await this.createNewModel(heat));
        }
        continue;
      }
      this.speciesList.push({
        best: speciesPopulation[0],
        size: speciesPopulation.length,
      });
      // Keep only the best models in the species.
      speciesPopulation.splice(this.config.survivorsPerSpecies);
      nextGeneration.push(
        ...speciesPopulation.map((member) => {
          member.species = speciesCounter;
          return member;
        }),
      );
      // Create children by mutating the best models in the species.
      // If the number of species is far too large (may happen in early
      // generations before this.similarityRange stabilizes), don't
      // create children for any low-ranked species beyond double the
      // target number of species.
      if (speciesCounter < this.config.numSpecies * 2) {
        for (const member of speciesPopulation) {
          for (let r = 0; r < this.config.numChildren; r++) {
            nextGeneration.push(await this.createChildModel(member, heat));
          }
        }
      }
      speciesCounter += 1;
    }
    for (let i = 0; i < this.config.newBloodPerGen; i++) {
      nextGeneration.push(this.createNewModel(heat));
    }
    // Adjust similarityRange to move towards the target number of species.
    // The square root helps prevent overcorrection.
    this.similarityRange *= Math.sqrt(speciesCounter / this.config.numSpecies);
    this.population = nextGeneration;
    return this.getBestModels().reduce((result, model) => {
      result[model.getId()] = model.getFitness();
      return result;
    }, {} as Record<string, number>);
  }

  private trackStagnation() {
    for (const model of this.population) {
      const fitness = model.getFitness();
      // If the current fitness is the best so far (for this model
      // and its ancestors), set it as the new peak.
      if (model.peakFitness == null || fitness > model.peakFitness) {
        model.peakFitness = fitness;
        model.peakGeneration = this.generation;
      }
    }
  }

  private getSpeciesPopulation(
    remainingPopulation: BespokeModel[],
    similarityAdjust: number,
  ) {
    // The best remaining model is the starting point for the species.
    const bestModel = remainingPopulation.reduce((best, curr) => {
      return this.compareFitness(curr, best) >= 0 ? curr : best;
    }, remainingPopulation[0]);
    // Calculate the distance of each remaining model from the best model.
    remainingPopulation.forEach((member) => {
      member.distance = this.calculateModelDistance(bestModel, member);
    });
    // Sort the models by distance from the best, farthest to nearest.
    remainingPopulation.sort((a, b) => b.distance - a.distance);
    // Calculate an initial similarity range if the current one is
    // not set or has somehow collapsed to 0.
    if (this.similarityRange <= 0) {
      // Calculate the target size of each species.
      const targetSize = Math.ceil(
        this.population.length / this.config.numSpecies,
      );
      // Get the distance of the model that is `targetSize * 2` models
      // away from the best model. The `* 2` is just a magic number to
      // avoid getting too many species in the initial generation.
      this.similarityRange =
        remainingPopulation[
          Math.max(0, remainingPopulation.length - targetSize * 2)
        ].distance;
    }
    // The species population will come from the end of the array, so
    // find the first model within the similarity range and split
    // the array there, removing the new species from the remaining
    // population and returning it.
    const firstSpeciesIndex = remainingPopulation.findIndex(
      (member) => member.distance < this.similarityRange * similarityAdjust,
    );
    invariant(firstSpeciesIndex >= 0, 'FAILED: firstSpeciesIndex >= 0');
    invariant(
      firstSpeciesIndex < remainingPopulation.length,
      'FAILED: firstSpeciesIndex < remainingPopulation.length',
    );
    return remainingPopulation.splice(firstSpeciesIndex);
  }

  private generatePopulation(populationSize: number) {
    return Array.from({length: populationSize}, () => this.createNewModel(1));
  }

  private getOutputSize() {
    return nullThrows(this.environmentSet).actionValueRanges.length;
  }

  private createNewModel(heat: number) {
    const network = new BespokeNeuralNetwork({
      ...this.config,
      outputSize: this.getOutputSize(),
    });
    const model = new BespokeModel(
      network,
      this.generation,
      this.environmentSet?.actionValueRanges ?? [],
    );
    model.setMetadata(this.config.modelMetadata);
    // Add some randomness on top of whatever the newly created model
    // has to start. 4 is an arbitrary value.
    this.mutate(network, 4 * heat);
    return model;
  }

  private async createChildModel(parent: BespokeModel, heat: number = 1) {
    const child = await parent.clone();
    this.mutate(child.network, heat);
    child.birthGeneration = this.generation;
    if (Math.random() < this.config.scrubRate) {
      child.network.scrub();
    }
    return child;
  }

  private mutate(model: BespokeNeuralNetwork, heat: number = 1) {
    const totalHeat = this.config.baseHeat * heat;
    if (totalHeat <= 0) {
      return;
    }

    // Adjust the rate of removing nodes and connections so that the
    // mutation tends to move the network towards the target size.
    const removeNodeRateAdjust =
      this.config.targetNodeCnt == null
        ? 1
        : (model.getNodeCount() - model.inputSize - model.outputSize) /
          this.config.targetNodeCnt;
    const removeConnectionRateAdjust =
      this.config.targetConnectionCnt == null
        ? 1
        : model.getConnectionCount() / this.config.targetConnectionCnt;

    // Use randomInteger() to determine how many nodes and connections
    // to add and remove. The average value returned from randomInteger()
    // is equal to the passed argument.
    const addNodeCnt = randomInteger(this.config.addNodeRate * totalHeat);
    const addConnectionCnt = randomInteger(
      this.config.addConnectionRate * totalHeat,
    );
    // Multiply the node removal rate by 0.5 (an arbitrary choice) since
    // removing a node in effect removes more because connections are
    // also removed and additional nodes may become disconnected.
    const removeNodeCnt = randomInteger(
      this.config.addNodeRate * totalHeat * removeNodeRateAdjust * 0.5,
    );
    const removeConnectionCnt = randomInteger(
      this.config.addConnectionRate * totalHeat * removeConnectionRateAdjust,
    );
    for (let i = 0; i < removeNodeCnt; i++) {
      model.removeRandomNode();
    }
    for (let i = 0; i < removeConnectionCnt; i++) {
      model.removeRandomConnection();
    }
    for (let i = 0; i < addNodeCnt; i++) {
      model.addRandomNode();
    }
    for (let i = 0; i < addConnectionCnt; i++) {
      model.addRandomConnection();
    }

    // Randomly adjust the weights and biases for each connection
    // and node. partialHeat is used to adjust both the size and
    // likelihood of a change without the combination fo the two
    // overshooting the desired amount of change.
    const partialHeat = Math.sqrt(totalHeat);
    model.mutateWeights(
      this.config.mutateWeightRate * partialHeat,
      this.config.mutateWeightFactor * partialHeat,
    );
    model.mutateBiases(
      this.config.mutateBiasRate * partialHeat,
      this.config.mutateBiasFactor * partialHeat,
    );
  }

  /**
   * Calculate the distance between two models. This runs the neural
   * network once for each input with the input set to 1 and all other
   * inputs set to 0. The distance is the sum of the absolute differences
   * between the outputs of the two models.
   *
   * This is a basic way to compare two models. A better comparison could
   * result in better species separation and more effective evolution.
   */
  private calculateModelDistance(
    model1: BespokeModel,
    model2: BespokeModel,
  ): number {
    const inputSize = Math.max(
      model1.network.inputSize,
      model2.network.inputSize,
    );
    const inputs = Array.from({length: inputSize}, () => 0);
    let distance = 0;
    for (let inputIndex = 0; inputIndex < inputSize; inputIndex++) {
      inputs[inputIndex] = 1;
      const outputs1 = model1.network.calculateOutputs(inputs);
      const outputs2 = model2.network.calculateOutputs(inputs);
      for (
        let outputIndex = 0;
        outputIndex < this.getOutputSize();
        outputIndex++
      ) {
        distance += Math.abs(outputs1[outputIndex] - outputs2[outputIndex]);
      }
      inputs[inputIndex] = 0;
    }
    return distance / (inputSize * this.getOutputSize());
  }

  /**
   * Compare two models by fitness, with stagnation and then
   * age as tiebreakers.
   */
  private compareFitness(a: BespokeModel, b: BespokeModel) {
    return (
      a.getFitness() - b.getFitness() ||
      a.peakGeneration - b.peakGeneration ||
      a.birthGeneration - b.birthGeneration
    );
  }
}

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
    private actionValueRanges: {min: number; max: number}[],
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
