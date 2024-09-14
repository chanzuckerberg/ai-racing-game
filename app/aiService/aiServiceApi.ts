import {AiEngineMetrics, AiModelMetrics} from '../aiEngine/aiEngineApi';
import {AiPlayerApi} from '../aiPlayer/aiPlayerApi';
import {ButtonStates, GameTickOutcome} from '../game/gameEngine';
import {GameMap} from '../game/gameMap';
import {JsonObject, JsonValue} from '../utils/miscUtils';

export type AiServiceApi = {
  /**
   * A name to identify this AI service implementation.
   */
  name: string;
  /**
   * Create an {@link AiService} instance.
   *
   * @param aiEngineConfig The configuration for the AI engine.
   * @param playerType The name of the AI player module to use for new models.
   */
  createAiService: (
    aiEngineConfig: JsonObject,
    playerType: string | undefined,
  ) => AiService;
  /**
   * @param name The unique name of the AI player module.
   * @returns The AI player module with the given name, or undefined if not found.
   */
  getAiPlayerModule: (name: string | undefined) => AiPlayerApi | undefined;
  /**
   * The list of known AI players that can be used.
   */
  aiPlayers: AiPlayerApi[];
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

/**
 * Information about a model. This is used instead of the model itself
 * so that the actual model can exist in a different context (e.g. on
 * the server).
 */
export type ModelInfo = {
  id: string;
  /** Implementation-dependent info about the model. Fields are
   * listed in {@link AiServiceApi.modelMetricKeys}. */
  metrics: AiModelMetrics;
  /** Metadata attached to the model. This is not used by the AI engine.
   * It is for callers to set and read for their own purposes. For
   * example, the AI player type for the model is stored here. */
  metadata: JsonObject | undefined;
};

export interface AiService {
  /**
   * Set the list of game maps used to calculate the fitness score of models.
   */
  setMapList(mapList: GameMap[]): void;

  /**
   * Train the models for one iteration. The models will play the
   * game on the given maps and their fitness will be calculated
   * based on their performance. The AI engine will then generate
   * the list of models for the next iteration based on that.
   *
   * This returns a promise so that the training can be done
   * asynchronously (e.g. on the server).
   *
   * @param heat How much to scale the changes made to the models.
   * @returns Information about the training process.
   */
  train(
    heat?: number,
  ): Promise<{evaluationTimes: number[]; evolutionTime: number}>;

  /**
   * Get the current iteration number. This number goes up each time
   * train() is called.
   */
  getIteration(): number;

  /**
   * Get the best models as chosen by the AI engine based on fitness scores.
   *
   * This is not async. The AI Service will get and store all the model info
   * at the end of each iteration, so this function can be instant.
   */
  getBestModels(): ModelInfo[];

  /**
   * Get the current population of models.
   *
   * This is not async. The AI Service will get and store all the model info
   * at the end of each iteration, so this function can be instant.
   */
  getPopulation(): ModelInfo[];

  /**
   * Get information about the engine state. The exact fields are
   * implementation-dependent and are listed in
   * {@link AiServiceApi.engineMetricKeys}.
   */
  getEngineMetrics(): AiEngineMetrics;

  /**
   * @param modelId Get the information about a model. This information
   * is provided instead of the model itself so that the actual model
   * can exist in a different context (e.g. on the server).
   *
   * This is not async. The AI Service will get and store all the model info
   * at the end of each iteration, so this function can be instant.
   *
   * Returns undefined if the model is not found in the current population.
   */
  getModelInfo(modelId: string): ModelInfo | undefined;

  /**
   * Get the AI player module for the given model. The system tracks
   * the AI player module for each model so the same one can always
   * be used when training/executing the model. If a different AI
   * player module were used, the results could be nonsensical.
   *
   * Returns undefined if the model is not found or if a recognized
   * AI player cannot be found from the information in the model.
   */
  getModelPlayer(modelId: string): AiPlayerApi | undefined;

  /**
   * Generate a recording of button presses for a model playing
   * the game on the given map. This can be used to play back the
   * game and see what the model does.
   */
  generateRecording(modelId: string, gameMap: GameMap): Promise<ButtonStates[]>;

  /**
   * Save a model to JSON data. The data returned could be a full
   * representation of the model or just, for example, an ID. The
   * only requirement is that the data can be used to load the model
   * via {@link loadModel}.
   *
   * If `clean` is true, then extraneous parts of the model (e.g.
   * disconnected nodes) will be removed before saving.
   */
  persistModel(modelId: string, clean?: boolean): Promise<JsonValue>;

  /**
   * Load a model from JSON data that was saved with {@link persistModel}.
   */
  loadModel(jsonData: unknown): Promise<ModelInfo>;

  /**
   * Given state information from the game engine, return the
   * fitness score. This does not require a model since the game
   * state has everything needed to calculate the score, regardless
   * of who or what was playing the game.
   *
   * The fitness score is a number that represents how well the
   * player did in the game. The higher the number, the better.
   * Changes to this calculation can have a big impact on the
   * training process.
   */
  calculateFitnessFromGameState(tickOutcome: GameTickOutcome): number;

  /**
   * Calculate and return the fitness of a single models on a single
   * maps. Does not change the fitness currently set on the model.
   */
  calculateFitness(modelId: string, gameMap: GameMap): Promise<number>;

  /**
   * Calculate and set the fitness of all models in the population
   * based on their performance for the current list of maps.
   *
   * This is useful to, for example, measure the fitness of the
   * models on a set of test maps separate from the training maps.
   * To do so, set the map list to the desired test maps, call this
   * function, and then if desired set the map list back.
   */
  calculateAllFitness(): Promise<void>;

  /**
   * Reset the fitness and any related data of all models in the
   * population. This is useful when, for example, changing the
   * list of maps used for training since the measure of fitness
   * has changed.
   */
  resetAllFitnessData(): Promise<void>;
}
