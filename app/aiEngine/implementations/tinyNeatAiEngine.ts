/**
 * This AiEngine implementation for TinyNEAT is no longer complete
 * and is not presently used in the project.
 */

import {TinyNEAT} from 'tinyneat';
import {Genome} from 'tinyneat/dist/genome';
import {
  BaseAiEngine,
  GenericEngineBuilder,
  AiModel,
  numberToMetricValue,
  numberToFixedMetricValue,
} from '../aiEngineApi';
import {JsonObject, JsonValue} from '../../utils/miscUtils';

export const buildTinyNeatAiEngine: GenericEngineBuilder<TinyNeatAiEngine> = (
  config,
) => new TinyNeatAiEngine(config);

export class TinyNeatAiEngine implements BaseAiEngine<TinyNeatAiGenome> {
  private rawEngine: ReturnType<typeof TinyNEAT>;

  constructor(config: {inputSize: number; outputSize: number}) {
    const {inputSize, outputSize} = config;
    this.rawEngine = TinyNEAT({...myNeatConfig, inputSize, outputSize});
  }

  getIteration() {
    return this.rawEngine.getCurrentGeneration();
  }

  getPopulation() {
    return this.rawEngine
      .getPopulation()
      .map((genome) => new TinyNeatAiGenome(genome));
  }

  getMetrics() {
    return {
      iter: numberToMetricValue(this.getIteration()),
      pop: numberToMetricValue(this.getPopulation().length),
    };
  }

  getModelMetrics(genome: TinyNeatAiGenome) {
    return {
      fit: numberToFixedMetricValue(genome.getFitness(), 4),
      size: numberToMetricValue(genome.getSize()),
    };
  }

  async evolve() {
    if (this.rawEngine.complete()) {
      throw new Error('Evolution already complete');
    }
    this.rawEngine.evolve();
  }

  resetFitness(): void {}

  getBestGenomes() {
    return this.rawEngine
      .getBestGenomes()
      .map((rawGenome) => new TinyNeatAiGenome(rawGenome));
  }

  getBestModels() {
    return this.getBestGenomes();
  }

  isTrainingComplete() {
    return this.rawEngine.complete();
  }

  addModel(): void {
    throw new Error('Method not implemented.');
  }
}

export class TinyNeatAiGenome implements AiModel {
  private metadata: JsonObject | undefined;

  constructor(private genome: Genome) {}

  async apply(inputs: number[]) {
    const rawOutputs = this.genome.process(inputs);
    return rawOutputs.map((output) => (output > 0 ? 1 : 0));
  }

  getFitness() {
    return this.genome.fitness;
  }

  setFitness(fitness: number) {
    this.genome.fitness = fitness;
  }

  getSize() {
    return this.genome.genes.length;
  }

  toJson(): JsonValue {
    throw new Error('Method not implemented.');
  }

  clone(): TinyNeatAiGenome {
    throw new Error('Method not implemented.');
  }

  cleanClone(): TinyNeatAiGenome {
    throw new Error('Method not implemented.');
  }

  setMetadata(data: JsonObject | undefined) {
    this.metadata =
      data === undefined ? undefined : JSON.parse(JSON.stringify(data));
  }

  getMetadata() {
    return this.metadata;
  }

  getId(): string {
    throw new Error('Method not implemented.');
  }
}

export const defaultNeatConfig = {
  initialPopulationSize: 50, // Number of networks in the population
  targetSpecies: 10, // Desired number of species to maintain
  maxGenerations: 100, // Stopping point for evolution

  maximumStagnation: 15, // Maximum number of generations a species is allowed to stay the same fitness before it is removed
  excessCoefficient: 2.0, // Coefficient representing how important excess genes are in measuring compatibility
  disjointCoefficient: 2.0, // Coefficient for disjoint genes
  weightDifferenceCoefficient: 1.0, // Coefficient for average weight difference (highly recommended for tuning)
  compatibilityThreshold: 6.0, // Threshold for speciation (highly recommended for tuning)
  compatibilityModifier: 0.3, // Rate to change the compatibility threshold at when target species count is not met
  survivalThreshold: 0.2, // Percentage of each species allowed to reproduce
  mutateOnlyProbability: 0.25, // Probability that a reproduction will only result from mutation and not crossover
  mateOnlyProbability: 0.2, // Probability an offspring will be created only through crossover without mutation
  addNodeProbability: 0.03, // Probability a new node gene will be added to the genome
  addLinkProbability: 0.05, // Probability a new connection will be added
  mutateWeightProbability: 0.3, // Probability a weight will be mutated
  interspeciesMatingRate: 0.01, // Percentage of crossovers allowed to occur between parents of different species
  mateByChoosingProbability: 0.6, // Probability that genes will be chosen one at a time from either parent during crossover
  mateByAveragingProbability: 0.4, // Probability that matching genes will be averaged during crossover
  reenableConnectionProbability: 0.01, // Probability that a connection is randomly reenabled during crossover

  fitnessSort: 'max',

  largeNetworkSize: 20, // A network with this many genes is considered to be large
  minimumSpeciesSize: 1, // The minimum number of offspring a species can have

  hallOfFameSize: 10, // The number of top-performing individuals to store

  inputSize: 1, // The number of inputs to each neural network
  outputSize: 1, // The number of outputs of each neural network

  // Plugin for the specific type of neural network (ANN, RNN, etc)
  // nnPlugin: ANNPlugin(),

  // Plugins for logging data
  // loggingPlugins: [ConsoleLogger()],
};

export const myNeatConfig01 = {
  maxGenerations: 100,
  // targetSpecies: 10,
  inputSize: 12,
  outputSize: 4,
  compatibilityThreshold: 4.5,
  addLinkProbability: 0.1,
  addNodeProbability: 0.2,
  mutateWeightProbability: 0.4,
  // interspeciesMatingRate: 0.01,
  largeNetworkSize: 500,
  // maximumStagnation: 10,
  // mateByChoosingProbability: 0.6,
};

export const myNeatConfig02 = {
  maxGenerations: 100,
  targetSpecies: 10,
  inputSize: 12,
  outputSize: 4,
  weightDifferenceCoefficient: 1.5,
  compatibilityThreshold: 6.0,
  addLinkProbability: 0.3,
  addNodeProbability: 0.3,
  mutateWeightProbability: 0.4,
  interspeciesMatingRate: 0.05,
  largeNetworkSize: 100,
  maximumStagnation: 10,
  mateByChoosingProbability: 0.6,
};

export const myNeatConfig03 = {
  initialPopulationSize: 50,
  maxGenerations: 100,
  targetSpecies: 10,
  inputSize: 12,
  outputSize: 4,
  weightDifferenceCoefficient: 0.5,
  compatibilityThreshold: 3.0,
  addLinkProbability: 0.3,
  addNodeProbability: 0.3,
  mutateWeightProbability: 0.6,
  interspeciesMatingRate: 0.02,
  largeNetworkSize: 100,
  maximumStagnation: 10,
  mateByChoosingProbability: 0.6,
};

export const myNeatConfig04 = {
  initialPopulationSize: 50, // 50 // Number of networks in the population
  targetSpecies: 10, // 10 // Desired number of species to maintain
  maxGenerations: 1000, // 100 // Stopping point for evolution

  maximumStagnation: 15, // 15 // Maximum number of generations a species is allowed to stay the same fitness before it is removed
  excessCoefficient: 2.0, // 2.0 // Coefficient representing how important excess genes are in measuring compatibility
  disjointCoefficient: 2.0, // 2.0 // Coefficient for disjoint genes
  weightDifferenceCoefficient: 5.0, // 1.0 // Coefficient for average weight difference (highly recommended for tuning)
  compatibilityThreshold: 6.0, // 6.0 // Threshold for speciation (highly recommended for tuning)
  compatibilityModifier: 0.6, // 0.3 // Rate to change the compatibility threshold at when target species count is not met
  survivalThreshold: 0.2, // 0.2 // Percentage of each species allowed to reproduce
  mutateOnlyProbability: 0.25, // 0.25 // Probability that a reproduction will only result from mutation and not crossover
  mateOnlyProbability: 0.2, // 0.2 // Probability an offspring will be created only through crossover without mutation
  addNodeProbability: 0.2, // 0.03 // Probability a new node gene will be added to the genome
  addLinkProbability: 0.3, // 0.05 // Probability a new connection will be added
  mutateWeightProbability: 0.7, // 0.3 // Probability a weight will be mutated
  interspeciesMatingRate: 0.01, // 0.01 // Percentage of crossovers allowed to occur between parents of different species
  mateByChoosingProbability: 0.6, // 0.6 // Probability that genes will be chosen one at a time from either parent during crossover
  mateByAveragingProbability: 0.4, // 0.4 // Probability that matching genes will be averaged during crossover
  reenableConnectionProbability: 0.01, // 0.01 // Probability that a connection is randomly reenabled during crossover

  largeNetworkSize: 100, // 20 // A network with this many genes is considered to be large
  minimumSpeciesSize: 1, // 1 // The minimum number of offspring a species can have

  hallOfFameSize: 10, // 10 // The number of top-performing individuals to store
};

export const myNeatConfig05 = {
  initialPopulationSize: 50, // 50 // Number of networks in the population
  targetSpecies: 20, // 10 // Desired number of species to maintain
  maxGenerations: 1000, // 100 // Stopping point for evolution

  maximumStagnation: 15, // 15 // Maximum number of generations a species is allowed to stay the same fitness before it is removed
  excessCoefficient: 2.0, // 2.0 // Coefficient representing how important excess genes are in measuring compatibility
  disjointCoefficient: 2.0, // 2.0 // Coefficient for disjoint genes
  weightDifferenceCoefficient: 2.0, // 1.0 // Coefficient for average weight difference (highly recommended for tuning)
  compatibilityThreshold: 4.0, // 6.0 // Threshold for speciation (highly recommended for tuning)
  compatibilityModifier: 0.6, // 0.3 // Rate to change the compatibility threshold at when target species count is not met
  survivalThreshold: 0.1, // 0.2 // Percentage of each species allowed to reproduce
  mutateOnlyProbability: 0.25, // 0.25 // Probability that a reproduction will only result from mutation and not crossover
  mateOnlyProbability: 0.2, // 0.2 // Probability an offspring will be created only through crossover without mutation
  addNodeProbability: 0.06, // 0.03 // Probability a new node gene will be added to the genome
  addLinkProbability: 0.1, // 0.05 // Probability a new connection will be added
  mutateWeightProbability: 0.5, // 0.3 // Probability a weight will be mutated
  interspeciesMatingRate: 0.01, // 0.01 // Percentage of crossovers allowed to occur between parents of different species
  mateByChoosingProbability: 0.6, // 0.6 // Probability that genes will be chosen one at a time from either parent during crossover
  mateByAveragingProbability: 0.4, // 0.4 // Probability that matching genes will be averaged during crossover
  reenableConnectionProbability: 0.01, // 0.01 // Probability that a connection is randomly reenabled during crossover

  largeNetworkSize: 200, // 20 // A network with this many genes is considered to be large
  minimumSpeciesSize: 1, // 1 // The minimum number of offspring a species can have

  hallOfFameSize: 10, // 10 // The number of top-performing individuals to store
};

export const myNeatConfig = {
  initialPopulationSize: 100, // 50 // Number of networks in the population
  targetSpecies: 10, // 10 // Desired number of species to maintain
  maxGenerations: 5000, // 100 // Stopping point for evolution

  maximumStagnation: 10, // 15 // Maximum number of generations a species is allowed to stay the same fitness before it is removed
  excessCoefficient: 2.0, // 2.0 // Coefficient representing how important excess genes are in measuring compatibility
  disjointCoefficient: 2.0, // 2.0 // Coefficient for disjoint genes
  weightDifferenceCoefficient: 1.0, // 1.0 // Coefficient for average weight difference (highly recommended for tuning)
  compatibilityThreshold: 9.0, // 6.0 // Threshold for speciation (highly recommended for tuning)
  compatibilityModifier: 0.3, // 0.3 // Rate to change the compatibility threshold at when target species count is not met
  survivalThreshold: 0.2, // 0.2 // Percentage of each species allowed to reproduce
  mutateOnlyProbability: 1.0, // 0.25 // Probability that a reproduction will only result from mutation and not crossover
  mateOnlyProbability: 0.0, // 0.2 // Probability an offspring will be created only through crossover without mutation
  addNodeProbability: 1.0, // 0.03 // Probability a new node gene will be added to the genome
  addLinkProbability: 0.4, // 0.05 // Probability a new connection will be added
  mutateWeightProbability: 0.3, // 0.3 // Probability a weight will be mutated
  interspeciesMatingRate: 0.01, // 0.01 // Percentage of crossovers allowed to occur between parents of different species
  mateByChoosingProbability: 0.6, // 0.6 // Probability that genes will be chosen one at a time from either parent during crossover
  mateByAveragingProbability: 0.4, // NOT USED // 0.4 // Probability that matching genes will be averaged during crossover
  reenableConnectionProbability: 0.1, // 0.01 // Probability that a connection is randomly reenabled during crossover

  largeNetworkSize: 200, // 20 // A network with this many genes is considered to be large
  minimumSpeciesSize: 1, // 1 // The minimum number of offspring a species can have

  hallOfFameSize: 10, // 10 // The number of top-performing individuals to store
};
