import type {AiEngineInfo} from '../aiEngine/aiEngineApi';
import type {AiTrainingMetrics, AiModelMetrics} from '../aiEngine/aiMetrics';
import type {AiGameApi} from '../aiGame/aiGameApi';
import type {AiPlayerApi} from '../aiPlayer/aiPlayerApi';
import type {GameParts} from '../gameEngine/gameEngineApi';
import type {GetPart} from '../utils/miscUtils';
import type {JsonObject, JsonValue} from '../utils/typeUtils';

export type AiServiceApi = {
  /**
   * A name to identify this AI service implementation.
   */
  name: string;
  /**
   * Create an {@link AiService} instance.
   *
   * @param aiGameModule The AI game module that allows the AI to interact
   *   with the game engine.
   * @param aiEngineType The name of the AI engine module to use.
   * @param aiEngineConfig The configuration for the AI engine.
   * @param playerType The name of the AI player module to use for new models.
   */
  createAiService: <Game extends GameParts<Game>>(
    aiGameModule: AiGameApi<Game>,
    aiEngineType: string,
    aiEngineConfig: JsonObject,
    playerType: string | undefined,
  ) => AiService<Game>;
  /**
   * A list of AI engine types that this service supports.
   */
  aiEngines: AiEngineInfo[];
};

/**
 * Information about a model. This is used instead of the model itself
 * so that the actual model can exist in a different context (e.g. on
 * the server).
 */
export type ModelInfo = {
  id: string;
  /**
   * Implementation-dependent info about the model. Fields are
   * listed in {@link AiEngineInfo.modelMetricKeys}.
   */
  metrics: AiModelMetrics;
  /**
   * Metadata attached to the model. This is not used by the AI engine.
   * It is for callers to set and read for their own purposes. For
   * example, the AI player type for the model is stored here.
   */
  metadata: JsonObject | undefined;
};

export interface AiService<Game extends GameParts<Game>> {
  /**
   * Free any resources used by the AI service or connected
   * AI engine.
   */
  release(): Promise<void>;

  /**
   * Get information about the AI engine being used by this service.
   */
  getAiEngineInfo(): AiEngineInfo;

  /**
   * Set the list of game scenarios used for training.
   */
  setTrainingScenarios(scenarios: GetPart<Game, 'scenario'>[]): void;

  /**
   * Train the models for one iteration. The training scenarios will be used
   * to judge and optimize the models, which may be regenerated or updated
   * in place to get the list of models that is the output of the iteration.
   *
   * This returns a promise so that the training can be done
   * asynchronously (e.g. on a server).
   *
   * @param heat A multiplier to the rate of training/exploration.
   * @returns The resulting fitness of each model if available.
   */
  train(heat?: number): Promise<Record<string, number> | null>;

  /**
   * Get the current iteration number. This number goes up each time
   * train() is called.
   */
  getIteration(): number;

  /**
   * Get the current population of models.
   *
   * This is not async. The AI Service will get and store all the model info
   * at the end of each iteration, so this function can be instant.
   */
  getPopulation(): ModelInfo[];

  /**
   * Get the "best" models as chosen by the AI engine. Depending on the AI
   * engine being used, this could be the entire population.
   *
   * This is not async. The AI Service will get and store all the model info
   * at the end of each iteration, so this function can be instant.
   */
  getBestModels(): ModelInfo[];

  /**
   * Get information about the engine state. The exact fields are
   * implementation-dependent and are listed in
   * {@link AiEngineInfo.engineMetricKeys}.
   */
  getTrainingMetrics(): AiTrainingMetrics;

  /**
   * Get the information about a model. This information is provided
   * instead of the model itself so that the actual model can exist
   * in a different context (e.g. on the server).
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
  getModelPlayer(modelId: string): AiPlayerApi<Game> | undefined;

  /**
   * Set the metadata for the given model.
   */
  setModelMetadata(modelId: string, metadata: JsonObject): Promise<void>;

  /**
   * Generate a recording of button presses for a model playing
   * the the given game scenario. This can be used to play back the
   * game and see what the model does.
   */
  generateRecording(
    modelId: string,
    scenario: GetPart<Game, 'scenario'>,
  ): Promise<GetPart<Game, 'input'>[]>;

  /**
   * Save a model to JSON data. The data returned could be a full
   * representation of the model or just, for example, an ID. The
   * only requirement is that the data can be used to load the model
   * via {@link loadModel}.
   *
   * Passing `clean = true` indicates that extraneous parts of the
   * model (e.g. disconnected nodes) should be removed before saving.
   */
  persistModel(modelId: string, clean?: boolean): Promise<JsonValue>;

  /**
   * Load a model from JSON data that was saved with {@link persistModel}.
   * This model will be added to the population of models. If you
   * continue training, the model could be modified or replaced.
   */
  loadModel(jsonData: unknown): Promise<ModelInfo>;

  /**
   * Calculate and return the fitness of each given model across
   * the set of provided scenarios.
   *
   * Fitness is a measure of how well the model performed in the
   * scenarios. The fitness for a given scenario is generally
   * calculated from just the end state of the game (e.g. final
   * time, score, etc). This is different from "reward" which
   * is a sum of incremental rewards for each step of the game.
   */
  calculateFitness(
    modelIds: string[],
    scenarios: GetPart<Game, 'scenario'>[],
  ): Promise<Record<string, number>>;

  /**
   * Reset the fitness and any related data of all models in the
   * population. This is useful when, for example, changing the
   * list of scenarios used for training since that changes the
   * measure of fitness.
   */
  resetAllFitnessData(): Promise<void>;
}
