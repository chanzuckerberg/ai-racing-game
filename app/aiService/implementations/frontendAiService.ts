import {JsonObject, sleep} from '../../utils/miscUtils';
import {GameMap} from '../../game/gameMap';
import {
  ButtonStates,
  GameEngine,
  GameTickOutcome,
  getLastSuccessfulOutcome,
} from '../../game/gameEngine';
import {
  aiEngineModule,
  AiEngineTypes,
} from '../../aiEngine/implementations/bespokeAiEngine';
import {directedAiPlayers} from '../../aiPlayer/implementations/directedAiPlayer';
import {AiService, AiServiceApi} from '../aiServiceApi';
import {AiPlayerApi} from '../../aiPlayer/aiPlayerApi';

const aiPlayers = [...directedAiPlayers];
const {defaultConfig, engineMetricKeys, modelMetricKeys} = aiEngineModule;

export const aiServiceModule: AiServiceApi = {
  name: 'frontend',
  createAiService: (aiEngineConfig, playerType) =>
    new FrontendAiService(aiEngineConfig, playerType),
  getAiPlayerModule,
  aiPlayers,
  defaultConfig,
  engineMetricKeys,
  modelMetricKeys,
};

const aiPlayerLookup = Object.fromEntries(
  aiPlayers.map((player) => [player.name, player]),
);

function getAiPlayerModule(name: string | undefined): AiPlayerApi | undefined {
  return aiPlayerLookup[name ?? ''];
}

function getPlayerTypeFromMetadata(metadata: JsonObject | undefined) {
  return metadata?.playerType == null ? undefined : String(metadata.playerType);
}

class FrontendAiService implements AiService {
  private aiEngine: AiEngineTypes['engine'];
  private mapList: GameMap[] = [];

  constructor(aiEngineConfig: JsonObject, playerType: string | undefined) {
    this.aiEngine = this.createAiEngine(aiEngineConfig, playerType);
  }

  setMapList(mapList: GameMap[]) {
    this.mapList = mapList;
  }

  async train(heat: number = 1) {
    const evaluationTimes: number[] = [];
    const order = [0] as const;
    // This is a bit of a hack that can be used if you want to
    // compare the performance of the two model implementations.
    // const order =
    //   Math.random() < 0.5 ? ([0, 1] as const) : ([1, 0] as const);
    for (const i of order) {
      // globalNeuralNetworkConfig.calculationMode = i;
      const evaluationStart = performance.now();
      await this.updateAllFitnesses(this.mapList);
      evaluationTimes[i] = performance.now() - evaluationStart;
    }
    const evolutionStart = performance.now();
    await this.aiEngine.evolve(heat);
    const evolutionTime = performance.now() - evolutionStart;
    return {
      evaluationTimes,
      evolutionTime,
    };
  }

  getIteration() {
    return this.aiEngine.getIteration();
  }

  getPopulation() {
    return this.aiEngine
      .getPopulation()
      .map((model) => this.extractModelInfo(model));
  }

  getBestModels() {
    return this.aiEngine
      .getBestModels()
      .map((model) => this.extractModelInfo(model));
  }

  getEngineMetrics() {
    return this.aiEngine.getMetrics();
  }

  getModelInfo(modelId: string) {
    const model = this.findModelById(modelId);
    if (model == null) {
      return undefined;
    }
    return this.extractModelInfo(model);
  }

  getModelPlayer(modelId: string) {
    const model = this.findModelById(modelId);
    const modelMetadata = model?.getMetadata();
    const playerType = getPlayerTypeFromMetadata(modelMetadata);
    return getAiPlayerModule(playerType);
  }

  async generateRecording(modelId: string, gameMap: GameMap) {
    const model = this.findModelById(modelId);
    if (model == null) {
      throw new Error(`Model not found: ${modelId}`);
    }
    const recording: ButtonStates[] = [];
    await this.runModel(model, gameMap, recording);
    return recording;
  }

  async persistModel(modelId: string, clean?: boolean) {
    const model = this.findModelById(modelId);
    if (model == null) {
      throw new Error(`Model not found: ${modelId}`);
    }
    const modelToPersist = clean ? model.cleanClone() : model;
    return modelToPersist.toJson();
  }

  async loadModel(jsonData: unknown) {
    const model = aiEngineModule.createModelFromJson(jsonData);
    this.aiEngine.addModel(model);
    return this.extractModelInfo(model);
  }

  calculateFitnessFromGameState(tickOutcome: GameTickOutcome) {
    const progress =
      (tickOutcome.playerDistance + 1) / (tickOutcome.totalDistance + 1);
    const finishBonus = tickOutcome.gameStatus === 'finished' ? 0.5 : 0;
    // When more than half way through the map, give a bonus for
    // speed. We don't give a speed bonus at the start because we
    // want models to get the basics right rather than drive out
    // of control.
    const speedBonus =
      Math.max(0, progress - 0.5) *
      600 *
      (tickOutcome.playerDistance / (tickOutcome.elapsedTime + 1));
    return progress + finishBonus + speedBonus;
  }

  async calculateFitness(modelId: string, gameMap: GameMap) {
    const model = this.findModelById(modelId);
    if (model == null) {
      throw new Error(`Model not found: ${modelId}`);
    }
    return await this.calculateFitnessOnMap(model, gameMap);
  }

  async calculateAllFitness() {
    // Don't call aiEngine.resetFitness() since that also resets all
    // data related to tracking fitness (e.g. stagnation), which the
    // caller may or may not want.
    for (const model of this.aiEngine.getPopulation()) {
      model.setFitness(-Infinity);
    }
    await this.updateAllFitnesses(this.mapList);
  }

  async resetAllFitnessData() {
    this.aiEngine.resetFitness();
  }

  private findModelById(modelId: string) {
    return this.aiEngine.getPopulation().find((m) => m.getId() === modelId);
  }

  private extractModelInfo(model: AiEngineTypes['model']) {
    return {
      id: model.getId(),
      metrics: this.aiEngine.getModelMetrics(model),
      metadata: model.getMetadata(),
    };
  }

  private async runModel(
    model: AiEngineTypes['model'],
    gameMap: GameMap,
    recording?: ButtonStates[],
  ) {
    const gameEngine = new GameEngine(gameMap);
    const metadata = model.getMetadata();
    const playerType = getPlayerTypeFromMetadata(metadata);
    const aiPlayerModule = getAiPlayerModule(playerType);
    if (aiPlayerModule == null) {
      throw new Error('Player type not found');
    }
    const aiPlayer = aiPlayerModule.createAiPlayer();
    // Run an initial tick with no button inputs just to get the game state.
    let tickOutcome = gameEngine.runGameTick({});
    // Count ticks here since tickOutcome.elapsedTicks doesn't
    // start until the player moves.
    let tickCounter = 0;
    while (
      // Stop if the player crashes or finishes.
      tickOutcome.gameStatus === 'playing' &&
      // Stop if the player has been playing for more than 200 seconds.
      tickCounter < 12000 &&
      // Stop if the player is not progressing fast enough.
      tickCounter < (tickOutcome.playerDistance + 2) * 200
    ) {
      // Get the AI player's button inputs based on the current game state.
      const buttonInputs = await aiPlayer.computeActionsFromGameState(
        tickOutcome,
        gameMap,
        model,
      );
      // Save a recording of the button inputs if requested.
      if (recording != null) {
        recording.push(buttonInputs);
      }
      // Update the game state based on the AI player's button inputs.
      tickOutcome = gameEngine.runGameTick(buttonInputs);
      tickCounter++;
    }
    return tickOutcome;
  }

  private async updateAllFitnesses(mapList: GameMap[]) {
    // If this is 1, the fitness is the average of the fitnesses for
    // each map. If it's greater than 1, then low scores on maps hurt
    // more than high scores help. This can help encourage models to
    // be good on all training maps rather than over-fitting to one.
    const unevenPenaltyFactor = 4;
    let breathTimer = performance.now();
    for (const model of this.aiEngine.getPopulation()) {
      // Let other things (e.g. UI updates) run every 100ms.
      if (performance.now() - breathTimer > 100) {
        await sleep(0);
        breathTimer = performance.now();
      }
      // Only calculate fitness if it hasn't been calculated yet.
      // This helps performance but means it's important that the
      // caller restore or reset the fitness data before calling
      // train() if they had made changes (e.g. calculating fitness
      // on a set of test maps different from the training set).
      if (!Number.isFinite(model.getFitness())) {
        let totalFitness = 0;
        for (const gameMap of mapList) {
          const fitness = await this.calculateFitnessOnMap(model, gameMap);
          totalFitness += Math.pow(
            Math.max(0, fitness),
            1 / unevenPenaltyFactor,
          );
        }
        model.setFitness(
          Math.pow(totalFitness / mapList.length, unevenPenaltyFactor),
        );
      }
    }
  }

  private async calculateFitnessOnMap(
    model: AiEngineTypes['model'],
    gameMap: GameMap,
  ) {
    // Get the final game state after running the model on the map.
    const tickOutcome = await this.runModel(model, gameMap);
    const lastSuccessfulOutcome = getLastSuccessfulOutcome(tickOutcome);
    return this.calculateFitnessFromGameState(lastSuccessfulOutcome);
  }

  private createAiEngine(
    aiEngineConfig: JsonObject,
    playerType: string | undefined,
  ) {
    const modelMetadata = aiEngineConfig.modelMetadata as JsonObject;
    const aiPlayerModule = getAiPlayerModule(playerType) ?? aiPlayers[0];
    return aiEngineModule.createEngine({
      ...aiEngineConfig,
      // Set the player type in the model metadata so it can always
      // be used with the same AI player.
      modelMetadata: {...modelMetadata, playerType: aiPlayerModule.name},
      // The AI player knows how many inputs it will provide to the model.
      inputSize: aiPlayerModule.modelInputSize,
      // The output is always the four arrow keys.
      outputSize: 4,
    });
  }
}
