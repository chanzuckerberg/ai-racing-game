import {sleep} from '../../utils/miscUtils';
import type {JsonObject} from '../../utils/typeUtils';
import {nullThrows} from '../../utils/typeUtils';
import type {GameParts} from '../../gameEngine/gameEngineApi';
import type {GetPart} from '../../utils/miscUtils';
import {reinforcementAiEngineModule} from '../../aiEngine/implementations/reinforcementAiEngine';
import {geneticAiEngineModule} from '../../aiEngine/implementations/geneticAiEngine';
import type {AiService, AiServiceApi} from '../aiServiceApi';
import type {
  AiTrainer,
  AiEngineApi,
  AiModel,
  AiParts,
} from '../../aiEngine/aiEngineApi';
import type {AiEnvironment} from '../../aiEngine/aiEnvironment';
import type {AiGameApi} from '../../aiGame/aiGameApi';

// To make Typescript typing work better, each entry here is a bundle
// of things that vary based in the AI engine type. That way, within
// each entry, we know exactly what engine type we're dealing with.
// If we instead had a list of just AI engine modules and chose one
// based on some input like the name, then the resulting type for the
// chosen entry would be a union of all the types in the array rather
// than a specific one, which can cause typing problems in some cases.
const aiEngines = [
  {
    ai: geneticAiEngineModule,
    createAiService<Game extends GameParts<Game>>(
      aiGameModule: AiGameApi<Game>,
      aiEngineConfig: JsonObject,
      playerType: string | undefined,
    ) {
      const aiService = new FrontendAiService(
        aiGameModule,
        this.ai,
        aiEngineConfig,
        playerType,
      );
      return {aiService};
    },
  },
  {
    ai: reinforcementAiEngineModule,
    createAiService<Game extends GameParts<Game>>(
      aiGameModule: AiGameApi<Game>,
      aiEngineConfig: JsonObject,
      playerType: string | undefined,
    ) {
      const aiService = new FrontendAiService(
        aiGameModule,
        this.ai,
        aiEngineConfig,
        playerType,
      );
      return {aiService};
    },
  },
] as const;

export const aiServiceModule: AiServiceApi = {
  name: 'frontend',
  createAiService: (aiGameModule, aiEngineName, aiEngineConfig, playerType) => {
    const aiEngine = nullThrows(
      aiEngines.find((engine) => engine.ai.name === aiEngineName),
    );
    return aiEngine.createAiService(aiGameModule, aiEngineConfig, playerType)
      .aiService;
  },
  aiEngines: aiEngines.map((engine) => engine.ai),
};

class FrontendAiService<Game extends GameParts<Game>, Ai extends AiParts<Ai>>
  implements AiService<Game>
{
  private aiTrainer: AiTrainer<Ai>;

  constructor(
    private aiGameModule: AiGameApi<Game>,
    private aiEngineModule: AiEngineApi<Ai>,
    aiEngineConfig: JsonObject,
    playerType: string | undefined,
  ) {
    this.aiTrainer = this.createAiTrainer(aiEngineConfig, playerType);
  }

  getAiEngineInfo() {
    return this.aiEngineModule;
  }

  async release() {
    await this.aiTrainer.release();
  }

  setTrainingScenarios(scenarios: GetPart<Game, 'scenario'>[]) {
    this.aiTrainer.setEnvironment(
      this.aiGameModule.createEnvironmentSet(scenarios),
    );
    this.aiTrainer.resetFitness();
  }

  async train(heat: number = 1) {
    return await this.aiTrainer.evolve(heat);
  }

  getIteration() {
    return this.aiTrainer.getIteration();
  }

  getPopulation() {
    return this.aiTrainer
      .getPopulation()
      .map((model) => this.extractModelInfo(model));
  }

  getBestModels() {
    return this.aiTrainer
      .getBestModels()
      .map((model) => this.extractModelInfo(model));
  }

  getTrainingMetrics() {
    return this.aiTrainer.getMetrics();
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
    const playerType =
      this.aiGameModule.getPlayerTypeFromMetadata(modelMetadata);
    return this.aiGameModule.getAiPlayerModule(playerType);
  }

  async setModelMetadata(modelId: string, metadata: JsonObject) {
    const model = this.findModelById(modelId);
    if (model == null) {
      throw new Error(`Model not found: ${modelId}`);
    }
    model.setMetadata(metadata);
  }

  async generateRecording(
    modelId: string,
    scenario: GetPart<Game, 'scenario'>,
  ) {
    const model = this.findModelById(modelId);
    if (model == null) {
      throw new Error(`Model not found: ${modelId}`);
    }
    const recording: GetPart<Game, 'input'>[] = [];
    const env = this.aiGameModule.createEnvironment(scenario);
    const metadata = model.getMetadata();
    let done = false;
    while (!done) {
      const visibleState = env.getVisibleState(metadata);
      const rawActionValues = await model.apply(visibleState);
      const stepOutcome = await env.step(rawActionValues, metadata);
      recording.push(...env.getLatestActions());
      done = stepOutcome.done;
    }
    return recording;
  }

  async persistModel(modelId: string, clean?: boolean) {
    const model = this.findModelById(modelId);
    if (model == null) {
      throw new Error(`Model not found: ${modelId}`);
    }
    const modelToPersist = clean ? await model.cleanClone() : model;
    return await modelToPersist.toJson();
  }

  async loadModel(jsonData: unknown) {
    const model = await this.aiEngineModule.createModelFromJson(jsonData);
    // If the model ID is already in use, append/increment a numeric suffix.
    const baseId = model.getId().replace(/-\d+$/, '');
    let suffix = 1;
    let modelId = `${baseId}-${suffix}`;
    while (this.findModelById(modelId) != null) {
      suffix += 1;
      modelId = `${baseId}-${suffix}`;
    }
    model.setId(modelId);
    this.aiTrainer.addModel(model);
    return this.extractModelInfo(model);
  }

  async calculateFitness(
    modelIds: string[],
    scenarios: GetPart<Game, 'scenario'>[],
  ) {
    const models = modelIds.map((modelId) =>
      nullThrows(this.findModelById(modelId), `Model not found: ${modelId}`),
    );
    return await this.innerCalculateFitness(models, scenarios);
  }

  async resetAllFitnessData() {
    this.aiTrainer.resetFitness();
  }

  private findModelById(modelId: string) {
    return this.aiTrainer.getPopulation().find((m) => m.getId() === modelId);
  }

  private extractModelInfo(model: GetPart<Ai, 'model'>) {
    return {
      id: model.getId(),
      metrics: this.aiTrainer.getModelMetrics(model),
      metadata: model.getMetadata(),
    };
  }

  private async innerCalculateFitness(
    modelList: AiModel[],
    scenarios: GetPart<Game, 'scenario'>[],
  ) {
    const envSet = this.aiGameModule.createEnvironmentSet(scenarios);
    const fitnesses: Record<string, number> = {};
    let breathTimer = performance.now();
    for (const model of modelList) {
      // Let other things (e.g. UI updates) run every 100ms.
      if (performance.now() - breathTimer > 100) {
        await sleep(0);
        breathTimer = performance.now();
      }
      envSet.reset();
      let env: AiEnvironment | null;
      while ((env = envSet.next())) {
        await this.calculateFitnessForEnv(model, env);
      }
      fitnesses[model.getId()] = envSet.getOverallScore();
    }
    return fitnesses;
  }

  private async calculateFitnessForEnv(model: AiModel, env: AiEnvironment) {
    const metadata = model.getMetadata();
    let done = false;
    while (!done) {
      const visibleState = env.getVisibleState(metadata);
      const actionValues = await model.apply(visibleState);
      done = (await env.step(actionValues, metadata)).done;
    }
    return env.getSummarizedScore();
  }

  private createAiTrainer(
    aiEngineConfig: JsonObject,
    playerType: string | undefined,
  ) {
    const modelMetadata = aiEngineConfig.modelMetadata as JsonObject;
    const aiPlayerModule =
      this.aiGameModule.getAiPlayerModule(playerType) ??
      this.aiGameModule.aiPlayers[0];
    return this.aiEngineModule.createTrainer(
      this.aiGameModule.createEnvironmentSet([]),
      {
        ...aiEngineConfig,
        // Set the player type in the model metadata so it can always
        // be used with the same AI player.
        modelMetadata: {...modelMetadata, playerType: aiPlayerModule.name},
        // The AI player knows how many inputs it will provide to the model.
        inputSize: aiPlayerModule.digestedStateSize,
      },
    );
  }

  calculateFitnessFromGameState(gameState: GetPart<Game, 'state'>) {
    return this.aiGameModule.calculateFitnessFromGameState(gameState);
  }
}
