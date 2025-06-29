import type {
  CartInput,
  CartState,
} from '../../gameEngine/implementations/cartPole/cartEnvironment';
import {CartEnvironment} from '../../gameEngine/implementations/cartPole/cartEnvironment';
import type {GetPart} from '../../utils/miscUtils';
import type {AiGameApi, AiGameEnvironment} from '../aiGameApi';
import type {CartPoleParts} from '../../gameEngine/implementations/cartPoleEngine';
import {cartPoleEngineModule} from '../../gameEngine/implementations/cartPoleEngine';
import {periodicAiPlayers} from '../../aiPlayer/implementations/cartPole/periodicAiPlayer';
import type {AiPlayerApi} from '../../aiPlayer/aiPlayerApi';
import type {AiEnvironmentSet} from '../../aiEngine/aiEnvironment';
import type {JsonObject} from '../../utils/typeUtils';
import {nullThrows} from '../../utils/typeUtils';

const aiPlayers = [...periodicAiPlayers];

const aiPlayerLookup = Object.fromEntries(
  aiPlayers.map((player) => [player.name, player]),
);

export const cartPoleAiModule: AiGameApi<CartPoleParts> = {
  name: 'CartPoleAi',
  description: 'AI for a simple racing game with carting physics.',
  getGameEngineModule: () => cartPoleEngineModule,
  calculateFitnessFromGameState: calculateFitnessFromGameState,
  calculateRewardFromGameState: calculateRewardFromGameState,
  createEnvironmentSet: (scenarios) => new AiCartEnvironmentSet(scenarios),
  createEnvironment: (scenario) => new AiCartEnvironment(scenario),
  getAiPlayerModule,
  getPlayerTypeFromMetadata,
  aiPlayers,
};

function getAiPlayerModule(
  name: string | undefined,
): AiPlayerApi<CartPoleParts> | undefined {
  return aiPlayerLookup[name ?? ''];
}

function getPlayerTypeFromMetadata(metadata: JsonObject | undefined) {
  return metadata?.playerType == null ? undefined : String(metadata.playerType);
}

function calculateFitnessFromGameState(gameState: CartState) {
  return gameState.elapsedTicks - (gameState.isDone ? 1 : 0);
}

export function calculateRewardFromGameState(gameState: CartState) {
  return gameState.isDone ? 0 : 1;
}

export class AiCartEnvironmentSet implements AiEnvironmentSet {
  actions = [[-1], [1]];
  actionValueRanges = [{min: -1, max: 1}];
  private envIndex = -1;
  private scenarioScores: number[] = [];

  constructor(private scenarios: GetPart<CartPoleParts, 'scenario'>[]) {}

  getVisibleStateSize(metadata: JsonObject): number {
    const playerType = getPlayerTypeFromMetadata(metadata);
    const playerModule = nullThrows(getAiPlayerModule(playerType));
    return playerModule.digestedStateSize;
  }

  getActions(metadata: JsonObject): number[][] {
    const playerType = getPlayerTypeFromMetadata(metadata);
    const playerModule = nullThrows(getAiPlayerModule(playerType));
    return playerModule.actions ?? this.actions;
  }

  getActionValueRanges(metadata: JsonObject): {min: number; max: number}[] {
    const playerType = getPlayerTypeFromMetadata(metadata);
    const playerModule = nullThrows(getAiPlayerModule(playerType));
    return playerModule.actionValueRanges ?? this.actionValueRanges;
  }

  next() {
    this.envIndex += 1;
    if (this.envIndex >= this.scenarios.length) {
      return null;
    }
    return new AiCartEnvironment(this.scenarios[this.envIndex], this);
  }

  reset() {
    this.envIndex = -1;
    this.scenarioScores = [];
  }

  getOverallScore() {
    const unevenPenaltyFactor = 4;
    let totalScore = 0;
    let scoreCnt = 0;
    for (const score of this.scenarioScores) {
      if (Number.isFinite(score)) {
        totalScore += Math.pow(Math.max(0, score), 1 / unevenPenaltyFactor);
        scoreCnt += 1;
      }
    }
    return Math.pow(totalScore / scoreCnt, unevenPenaltyFactor);
  }

  updateScenarioScore(score: number) {
    this.scenarioScores[this.envIndex] = score;
  }
}

export class AiCartEnvironment implements AiGameEnvironment<CartPoleParts> {
  gameEngine: CartEnvironment;
  private unclaimedReward = 0;
  private tickCounter = 0;
  private done = false;
  private latestActions: GetPart<CartPoleParts, 'input'>[] = [];

  constructor(
    private scenario: GetPart<CartPoleParts, 'scenario'>,
    private envSet?: AiCartEnvironmentSet,
  ) {
    this.gameEngine = new CartEnvironment(scenario);
  }

  // Javascript arrow functions within an object literal inherit the
  // parent `this` context, so for such functions within `innerEnv`,
  // `this` is the parent AiCartEnvironment instance.
  innerEnv: GetPart<CartPoleParts, 'environment'> = {
    step: (gameInputs: CartInput) => {
      if (this.done) {
        return nullThrows(this.innerEnv.getState());
      }
      const gameState = this.gameEngine.step(gameInputs);
      this.tickCounter += 1;
      this.envSet?.updateScenarioScore(
        calculateFitnessFromGameState(gameState),
      );
      this.unclaimedReward += calculateRewardFromGameState(gameState);
      this.done = this.tickCounter > 500 || gameState.isDone;
      return gameState;
    },

    getState: () => {
      return this.gameEngine.getState();
    },

    getLastValidState: () => {
      return this.gameEngine.getLastValidState();
    },

    getScenario: () => {
      return this.scenario;
    },

    renderUiState: () => {},

    clearUiState: () => {},
  };

  getSummarizedScore(): number {
    return calculateFitnessFromGameState(this.innerEnv.getState());
  }

  async step(action: number[], metadata: JsonObject | undefined) {
    const player = this.getAiPlayer(metadata);
    this.latestActions = await player.step(action);
    const reward = this.unclaimedReward;
    this.unclaimedReward = 0;
    return {
      done: this.done,
      reward,
    };
  }

  getLatestActions() {
    return this.latestActions;
  }

  getVisibleState(metadata: JsonObject | undefined) {
    const player = this.getAiPlayer(metadata);
    return player.getVisibleState();
  }

  private getAiPlayer(metadata: JsonObject | undefined) {
    const playerType = getPlayerTypeFromMetadata(metadata);
    const playerModule = nullThrows(getAiPlayerModule(playerType));
    return playerModule.wrapEnvironment(this.innerEnv);
  }
}
