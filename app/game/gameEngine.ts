import {GameMap} from './gameMap';
import {PlayerObject} from './playerObject';
import {nullThrows, shallowCopy} from '../utils/miscUtils';
import {
  degreesToRadians,
  floorCoord,
  normalizeModulo,
  radiansToDegrees,
  rotateVector,
  vectorLength,
  vectorToRadians,
} from '../utils/mathUtils';

export const BUTTONS = [
  'ArrowLeft',
  'ArrowRight',
  'ArrowUp',
  'ArrowDown',
] as const;
export type Button = (typeof BUTTONS)[number];
export type ButtonStates = {[K in Button]?: boolean};

// The duration of one game tick in ms. 60 FPS
export const TICK_DURATION = 1000 / 60;

export type GameStatus =
  (typeof CELL_TO_GAME_STATUS)[keyof typeof CELL_TO_GAME_STATUS];
export type GameTickOutcome = ReturnType<GameEngine['_runGameTick']> & {
  previousOutcome?: GameTickOutcome;
};

export function getLastSuccessfulOutcome(
  tickOutcome: GameTickOutcome,
): GameTickOutcome {
  return tickOutcome.previousOutcome != null &&
    tickOutcome.gameStatus == 'crashed'
    ? tickOutcome.previousOutcome
    : tickOutcome;
}

export class GameEngine {
  private player: PlayerObject;
  private playerStarted: boolean = false;
  private elapsedTicks: number = 0;
  private lastOutcome: GameTickOutcome | undefined = undefined;

  constructor(private gameMap: GameMap) {
    this.player = new PlayerObject(
      shallowCopy(this.gameMap.startPosition ?? {x: 0.5, y: 0.5}),
    );
    this.player.angle = this.gameMap.startAngle;
    this.player.velocity = {x: 0, y: 0};
  }

  renderPlayerUi(mapElem: HTMLElement) {
    this.player.renderUi(mapElem);
  }

  clearPlayerUi() {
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
  runGameTick(buttonInputs: ButtonStates) {
    if (this.lastOutcome == null || this.lastOutcome.gameStatus === 'playing') {
      if (this.lastOutcome != null) {
        this.lastOutcome.previousOutcome = undefined;
      }
      const previousOutcome = this.lastOutcome;
      this.lastOutcome = this._runGameTick(buttonInputs);
      this.lastOutcome.previousOutcome = previousOutcome;
    }
    return this.lastOutcome;
  }

  private _runGameTick(buttonInputs: ButtonStates) {
    if (Object.values(buttonInputs).some((v) => v)) {
      this.playerStarted = true;
    }
    const previousSpeed = vectorLength(this.player.velocity);
    const previousAngleRad = degreesToRadians(this.player.angle);
    const previousPosition = {...this.player.position};

    // Calculate physics
    if (this.playerStarted) {
      if (buttonInputs['ArrowUp']) {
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
      const mainAxisDecel = buttonInputs['ArrowDown']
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
      if (buttonInputs['ArrowLeft']) {
        this.player.angle -= PHYSICS.rotationSpeed / rotationResistance;
      }
      if (buttonInputs['ArrowRight']) {
        this.player.angle += PHYSICS.rotationSpeed / rotationResistance;
      }
      this.player.angle = normalizeModulo(this.player.angle, 360);

      this.player.position.x += this.player.velocity.x;
      this.player.position.y += this.player.velocity.y;

      this.elapsedTicks += 1;
    }

    const elapsedTime = this.elapsedTicks * TICK_DURATION;

    const playerCell = this.gameMap.getCell({
      x: Math.floor(this.player.position.x),
      y: Math.floor(this.player.position.y),
    });
    const gameStatus =
      playerCell == null ? 'crashed' : CELL_TO_GAME_STATUS[playerCell.content];
    this.player.crashed = gameStatus === 'crashed';

    const totalDistance = nullThrows(this.gameMap.getStartCell()).goalDistance;
    const playerDistance =
      totalDistance -
      nullThrows(
        this.gameMap.getCell(
          floorCoord(
            // this.player.position, //
            gameStatus === 'crashed' ? previousPosition : this.player.position,
          ),
        ),
      ).goalDistance;

    const playerSpeed = vectorLength(this.player.velocity);
    const wheelDistance: number =
      (this.lastOutcome?.wheelDistance ?? 0) + playerSpeed;
    const lastOutcome = this.lastOutcome;
    const turnDistance: number =
      lastOutcome == null
        ? 0
        : lastOutcome.turnDistance +
          Math.abs(this.player.angle - lastOutcome.playerAngle);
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
      totalDistance,
      elapsedTicks: this.elapsedTicks,
      elapsedTime,
      gameStatus,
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
