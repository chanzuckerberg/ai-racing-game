import {DriftVehicle} from './driftVehicle';
import {shallowCopy} from '../../../utils/miscUtils';
import {nullThrows} from '../../../utils/typeUtils';
import {
  degreesToRadians,
  floorCoord,
  normalizeModulo,
  radiansToDegrees,
  rotateVector,
  vectorLength,
  vectorToRadians,
} from '../../../utils/mathUtils';
import type {GameEnvironment} from '../../gameEngineApi';
import type {GetPart} from '../../../utils/miscUtils';
import type {DriftRacerParts} from '../driftRacerEngine';

export type DriftInput = readonly [
  // acceleration: -1: brake, 0: coast, 1: accelerate
  number,
  // steering: -1: turn left, 0: none, 1: turn right
  number,
];

export function forceValidGameInputs(inputs: DriftInput): DriftInput {
  return [
    Math.max(-1, Math.min(1, Math.round(inputs[0]))),
    Math.max(-1, Math.min(1, Math.round(inputs[1]))),
  ] as const;
}

// The duration of one game tick in ms. 60 FPS
export const TICK_DURATION = 1000 / 60;

export type GameStatus =
  (typeof CELL_TO_GAME_STATUS)[keyof typeof CELL_TO_GAME_STATUS];
export type DriftState = ReturnType<DriftEnvironment['_runGameTick']> & {
  previousOutcome?: DriftState;
};

export function getLastSuccessfulOutcome(gameState: DriftState): DriftState {
  return gameState.previousOutcome != null && gameState.gameStatus == 'crashed'
    ? gameState.previousOutcome
    : gameState;
}

export class DriftEnvironment implements GameEnvironment<DriftRacerParts> {
  private player: DriftVehicle;
  private playerStarted: boolean = false;
  private elapsedTicks: number = 0;
  private latestOutcome: DriftState;

  constructor(private scenario: GetPart<DriftRacerParts, 'scenario'>) {
    this.player = new DriftVehicle(
      shallowCopy(this.scenario.startPosition ?? {x: 0.5, y: 0.5}),
    );
    this.player.angle = this.scenario.startAngle;
    this.player.velocity = {x: 0, y: 0};
    this.latestOutcome = this._runGameTick([0, 0]);
  }

  renderUiState() {
    this.player.renderUi(this.scenario.htmlElem);
  }

  clearUiState() {
    this.player.clearUi();
  }

  /**
   * Run a single game tick with the given button inputs. Returns the
   * outcome of the tick:
   * - playerPosition: player's position from the top-left of the map
   * - playerSpeed: player's speed (how far they moved this tick)
   * - playerMoveAngle: angle the player is moving in
   * - playerAngle: angle the player is facing
   * - wheelDistance: total distance moved since the start of the game
   *   (maybe useful for calculating fitness)
   * - turnDistance: total angle turned since the start of the game
   *   (probably not useful)
   * - playerDistance: distance the player has progressed towards the
   *   goal, measured in whole blocks (cells)
   * - totalDistance: total distance from the start to the goal
   * - elapsedTicks: number of ticks that have passed since the start
   * - elapsedTime: in-game time that has passed since the start
   *   (elapsedTicks * TICK_DURATION)
   * - gameStatus: 'playing', 'crashed', or 'finished'
   */
  step(gameInputs: GetPart<DriftRacerParts, 'input'>) {
    if (this.latestOutcome.gameStatus === 'playing') {
      this.latestOutcome.previousOutcome = undefined;
      const previousOutcome = this.latestOutcome;
      this.latestOutcome = this._runGameTick(gameInputs);
      this.latestOutcome.previousOutcome = previousOutcome;
    } else {
      this.latestOutcome.updated = false;
    }
    return this.latestOutcome;
  }

  getScenario() {
    return this.scenario;
  }

  getState() {
    return this.latestOutcome;
  }

  getLastValidState() {
    return getLastSuccessfulOutcome(this.latestOutcome);
  }

  private _runGameTick(gameInputs: DriftInput) {
    const [inputAcceleration, inputRotation] = forceValidGameInputs(gameInputs);
    if (inputAcceleration !== 0 || inputRotation !== 0) {
      this.playerStarted = true;
    }
    const previousSpeed = vectorLength(this.player.velocity);
    const previousAngleRad = degreesToRadians(this.player.angle);

    // Calculate physics
    if (this.playerStarted) {
      if (inputAcceleration > 0) {
        this.player.velocity.x +=
          Math.cos(previousAngleRad) * PHYSICS.acceleration;
        this.player.velocity.y +=
          Math.sin(previousAngleRad) * PHYSICS.acceleration;
      }

      const {x: mainAxisVelocity, y: crossAxisVelocity} = rotateVector(
        this.player.velocity,
        -previousAngleRad,
      );
      const mainAxisSpeed = Math.abs(mainAxisVelocity);
      const crossAxisSpeed = Math.abs(crossAxisVelocity);
      const mainVelocitySign = mainAxisVelocity < 0 ? -1 : 1;
      const crossVelocitySign = crossAxisVelocity < 0 ? -1 : 1;
      const mainAxisDecel =
        inputAcceleration < 0
          ? PHYSICS.mainAxisBrakeDecel.base +
            mainAxisSpeed * PHYSICS.mainAxisBrakeDecel.multiplier
          : PHYSICS.mainAxisDecel.base +
            mainAxisSpeed * PHYSICS.mainAxisDecel.multiplier;
      const crossAxisDecel =
        PHYSICS.crossAxisDecel.base +
        crossAxisSpeed * PHYSICS.crossAxisDecel.multiplier;
      this.player.velocity = rotateVector(
        {
          x: Math.max(0, mainAxisSpeed - mainAxisDecel) * mainVelocitySign,
          y: Math.max(0, crossAxisSpeed - crossAxisDecel) * crossVelocitySign,
        },
        previousAngleRad,
      );

      const rotationResistance =
        PHYSICS.rotationResistance.base +
        PHYSICS.rotationResistance.multiplier * Math.abs(previousSpeed);
      this.player.angle +=
        (inputRotation * PHYSICS.rotationSpeed) / rotationResistance;
      this.player.angle = normalizeModulo(this.player.angle, 360);

      this.player.position.x += this.player.velocity.x;
      this.player.position.y += this.player.velocity.y;

      this.elapsedTicks += 1;
    }

    const elapsedTime = this.elapsedTicks * TICK_DURATION;

    const playerCell = this.scenario.getCell({
      x: Math.floor(this.player.position.x),
      y: Math.floor(this.player.position.y),
    });
    const gameStatus =
      playerCell == null ? 'crashed' : CELL_TO_GAME_STATUS[playerCell.content];
    this.player.crashed = gameStatus === 'crashed';

    const totalDistance = nullThrows(this.scenario.getStartCell()).goalDistance;
    const playerDistance =
      totalDistance -
      nullThrows(this.scenario.getCell(floorCoord(this.player.position)))
        .goalDistance;

    const playerSpeed = vectorLength(this.player.velocity);
    const lastOutcome = this.latestOutcome;
    const wheelDistance: number =
      (lastOutcome?.wheelDistance ?? 0) + playerSpeed;
    const turnDistance: number =
      lastOutcome == null
        ? 0
        : lastOutcome.turnDistance +
          Math.abs(this.player.angle - lastOutcome.playerAngle);
    const maxPlayerDistance = Math.max(
      lastOutcome?.maxPlayerDistance ?? 0,
      playerDistance,
    );
    const playerMoveAngle = normalizeModulo(
      radiansToDegrees(vectorToRadians(this.player.velocity)),
      360,
    );

    return {
      playerPosition: {...this.player.position},
      playerSpeed,
      playerMoveAngle,
      playerAngle: this.player.angle,
      turnDistance,
      wheelDistance,
      playerDistance,
      maxPlayerDistance,
      totalDistance,
      elapsedTicks: this.elapsedTicks,
      elapsedTime,
      gameStatus,
      updated: true,
    };
  }
}

const PHYSICS = {
  rotationSpeed: 4,
  acceleration: 0.0002,
  mainAxisDecel: {
    base: 0.00005,
    multiplier: 0.002,
  },
  mainAxisBrakeDecel: {
    base: 0.0002,
    multiplier: 0.02,
  },
  crossAxisDecel: {
    base: 0.00012,
    multiplier: 0.004,
  },
  rotationResistance: {
    base: 2,
    multiplier: 125,
  },
};

const CELL_TO_GAME_STATUS = {
  empty: 'playing',
  wall: 'crashed',
  finish: 'finished',
} as const;
