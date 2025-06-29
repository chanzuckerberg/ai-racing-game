import type {
  DriftInput,
  DriftState,
} from '../../gameEngine/implementations/driftRacer/driftEnvironment';
import {
  DriftEnvironment,
  getLastSuccessfulOutcome,
} from '../../gameEngine/implementations/driftRacer/driftEnvironment';
import type {GetPart} from '../../utils/miscUtils';
import type {AiGameApi, AiGameEnvironment} from '../aiGameApi';
import type {DriftRacerParts} from '../../gameEngine/implementations/driftRacerEngine';
import {driftRacerEngineModule} from '../../gameEngine/implementations/driftRacerEngine';
import {directedAiPlayers} from '../../aiPlayer/implementations/driftRacer/directedAiPlayer';
import type {AiPlayerApi} from '../../aiPlayer/aiPlayerApi';
import type {AiEnvironmentSet} from '../../aiEngine/aiEnvironment';
import type {JsonObject} from '../../utils/typeUtils';
import {nullThrows} from '../../utils/typeUtils';

const aiPlayers = [...directedAiPlayers];

const aiPlayerLookup = Object.fromEntries(
  aiPlayers.map((player) => [player.name, player]),
);

export const driftRacerAiModule: AiGameApi<DriftRacerParts> = {
  name: 'DriftRacerAi',
  description: 'AI for a simple racing game with drifting physics.',
  getGameEngineModule: () => driftRacerEngineModule,
  calculateFitnessFromGameState: calculateFitnessFromGameState,
  calculateRewardFromGameState: calculateRewardFromGameState,
  createEnvironmentSet: (scenarios) => new AiDriftEnvironmentSet(scenarios),
  createEnvironment: (scenario) => new AiDriftEnvironment(scenario),
  getAiPlayerModule,
  getPlayerTypeFromMetadata,
  aiPlayers,
};

function getAiPlayerModule(
  name: string | undefined,
): AiPlayerApi<DriftRacerParts> | undefined {
  return aiPlayerLookup[name ?? ''];
}

function getPlayerTypeFromMetadata(metadata: JsonObject | undefined) {
  return metadata?.playerType == null ? undefined : String(metadata.playerType);
}

function calculateFitnessFromGameState(gameState: DriftState | undefined) {
  if (gameState == null) {
    return 0;
  }
  gameState = getLastSuccessfulOutcome(gameState);
  const progress =
    (gameState.playerDistance + 1) / (gameState.totalDistance + 1);
  const finishBonus = gameState.gameStatus === 'finished' ? 0.5 : 0;
  // When more than half way through the map, give a bonus for
  // speed. We don't give a speed bonus at the start because we
  // want models to get the basics right rather than drive out
  // of control.
  const speedBonus =
    Math.max(0, progress - 0.5) *
    600 *
    (gameState.playerDistance / (gameState.elapsedTime + 1));
  return progress + finishBonus + speedBonus;
}

export function calculateRewardFromGameState(
  gameState: DriftState | undefined,
) {
  if (gameState == null || !gameState.updated) {
    return 0;
  }
  const timePenalty = -2;
  const speedReward =
    gameState.playerSpeed > 0 ? 1 - 1 / (1000 * gameState.playerSpeed + 1) : 0;
  const progressReward =
    gameState.previousOutcome != null && gameState.gameStatus !== 'crashed'
      ? 100 *
        (gameState.playerDistance - gameState.previousOutcome.playerDistance)
      : 0;
  const bestProgressReward =
    gameState.previousOutcome != null &&
    gameState.playerDistance > gameState.previousOutcome.maxPlayerDistance
      ? 1000 *
        (gameState.playerDistance - gameState.previousOutcome.maxPlayerDistance)
      : 0;
  const crashPenalty =
    gameState.gameStatus === 'crashed' &&
    gameState.previousOutcome?.gameStatus !== 'crashed'
      ? -1000
      : 0;
  const finishReward =
    gameState.gameStatus === 'finished' &&
    gameState.previousOutcome?.gameStatus !== 'finished'
      ? 1000
      : 0;
  return (
    timePenalty +
    speedReward +
    progressReward +
    bestProgressReward +
    crashPenalty +
    finishReward
  );
}

export const GAME_ACTION_VALUE_RANGES = [
  {min: -1, max: 1}, // acceleration: -1: brake, 0: coast, 1: accelerate
  {min: -1, max: 1}, // steering: -1: turn left, 0: none, 1: turn right
];
export const GAME_ACTIONS = [1, 0, -1].flatMap((accel) =>
  [-1, 0, 1].map((turn) => [accel, turn]),
);

export class AiDriftEnvironmentSet implements AiEnvironmentSet {
  actions = GAME_ACTIONS;
  actionValueRanges = GAME_ACTION_VALUE_RANGES;
  private envIndex = -1;
  private scenarioScores: number[] = [];

  constructor(private scenarios: GetPart<DriftRacerParts, 'scenario'>[]) {}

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
    return new AiDriftEnvironment(this.scenarios[this.envIndex], this);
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

export class AiDriftEnvironment implements AiGameEnvironment<DriftRacerParts> {
  gameEngine: DriftEnvironment;
  private unclaimedReward = 0;
  private tickCounter = 0;
  private done = false;
  private latestActions: GetPart<DriftRacerParts, 'input'>[] = [];

  constructor(
    private scenario: GetPart<DriftRacerParts, 'scenario'>,
    private envSet?: AiDriftEnvironmentSet,
  ) {
    this.gameEngine = new DriftEnvironment(scenario);
  }

  // Javascript arrow functions within an object literal inherit the
  // parent `this` context, so for such functions within `innerEnv`,
  // `this` is the parent AiDriftEnvironment instance.
  innerEnv: GetPart<DriftRacerParts, 'environment'> = {
    step: (gameInputs: DriftInput) => {
      if (this.done) {
        return nullThrows(this.innerEnv.getState());
      }
      const gameState = this.gameEngine.step(gameInputs);
      this.tickCounter += 1;
      this.envSet?.updateScenarioScore(
        calculateFitnessFromGameState(gameState),
      );
      this.unclaimedReward += calculateRewardFromGameState(gameState);
      this.done =
        // Stop if more than 200 game seconds has passed.
        this.tickCounter > 12000 ||
        // Stop if the player is not progressing fast enough.
        this.tickCounter > (gameState.playerDistance + 2) * 200 ||
        gameState.gameStatus !== 'playing';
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
