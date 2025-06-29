import type {
  DriftInput,
  DriftState,
} from '../../../gameEngine/implementations/driftRacer/driftEnvironment';
import {
  forceValidGameInputs,
  getLastSuccessfulOutcome,
} from '../../../gameEngine/implementations/driftRacer/driftEnvironment';
import type {GetPart} from '../../../utils/miscUtils';
import {INFINITE_DISTANCE} from '../../../gameEngine/implementations/driftRacer/driftMap';
import {DriftVehicle} from '../../../gameEngine/implementations/driftRacer/driftVehicle';
import type {Vec2d} from '../../../utils/mathUtils';
import {coordToIndex, mirrorX} from '../../../utils/mathUtils';
import {
  normalizeModulo,
  floorCoord,
  rotateVectorByQuarterTurns,
} from '../../../utils/mathUtils';
import {nullThrows} from '../../../utils/typeUtils';
import {createElem} from '../../../utils/uiUtils';
import type {AiPlayer, AiPlayerApi} from '../../aiPlayerApi';
import type {DriftRacerParts} from '../../../gameEngine/implementations/driftRacerEngine';
import {driftRacerEngineModule} from '../../../gameEngine/implementations/driftRacerEngine';

export type ViewDistances = {front: number; back: number; side: number};
export type Config = {
  /** How far to view in each direction relative to the direction the
   * player is facing (rounded to 90 degrees). */
  viewDistances: ViewDistances;
  /** How many ticks to wait between updating the AI player's actions.
   * Larger values make the AI player slower to react but make running
   * (and thus training) the AI faster. */
  frequency: number;
  /** Whether to automatically flip the view so that the cells closer
   * to the finish are always on the left. */
  autoFlip: boolean;
  /** Whether to cull cells that are farther down the track but behind
   * walls. These can confuse the AI. Culling makes them look like walls. */
  cull: boolean;
};

export const directedAiPlayers = [
  createAiPlayerModule({
    viewDistances: {front: 1, side: 1, back: 0},
    frequency: 1,
    autoFlip: false,
    cull: false,
  }),
  createAiPlayerModule({
    viewDistances: {front: 1, side: 1, back: 0},
    frequency: 4,
    autoFlip: false,
    cull: false,
  }),
  createAiPlayerModule({
    viewDistances: {front: 1, side: 1, back: 0},
    frequency: 1,
    autoFlip: false,
    cull: true,
  }),
  createAiPlayerModule({
    viewDistances: {front: 1, side: 1, back: 0},
    frequency: 4,
    autoFlip: false,
    cull: true,
  }),
  createAiPlayerModule({
    viewDistances: {front: 2, side: 1, back: 0},
    frequency: 1,
    autoFlip: false,
    cull: true,
  }),
  createAiPlayerModule({
    viewDistances: {front: 2, side: 1, back: 0},
    frequency: 4,
    autoFlip: false,
    cull: true,
  }),
  createAiPlayerModule({
    viewDistances: {front: 1, side: 1, back: 0},
    frequency: 1,
    autoFlip: true,
    cull: false,
  }),
  createAiPlayerModule({
    viewDistances: {front: 1, side: 1, back: 0},
    frequency: 4,
    autoFlip: true,
    cull: false,
  }),
  createAiPlayerModule({
    viewDistances: {front: 1, side: 1, back: 0},
    frequency: 1,
    autoFlip: true,
    cull: true,
  }),
  createAiPlayerModule({
    viewDistances: {front: 1, side: 1, back: 0},
    frequency: 4,
    autoFlip: true,
    cull: true,
  }),
  createAiPlayerModule({
    viewDistances: {front: 2, side: 1, back: 0},
    frequency: 1,
    autoFlip: true,
    cull: true,
  }),
  createAiPlayerModule({
    viewDistances: {front: 2, side: 1, back: 0},
    frequency: 4,
    autoFlip: true,
    cull: true,
  }),
  createAiPlayerModule({
    viewDistances: {front: 2, side: 1, back: 1},
    frequency: 1,
    autoFlip: true,
    cull: true,
  }),
  createAiPlayerModule({
    viewDistances: {front: 2, side: 1, back: 1},
    frequency: 4,
    autoFlip: true,
    cull: true,
  }),
  createAiPlayerModule({
    viewDistances: {front: 3, side: 1, back: 0},
    frequency: 4,
    autoFlip: true,
    cull: true,
  }),
  createAiPlayerModule({
    viewDistances: {front: 3, side: 1, back: 0},
    frequency: 8,
    autoFlip: true,
    cull: true,
  }),
];

export function createAiPlayerModule(
  config: Config,
): AiPlayerApi<DriftRacerParts> {
  const {viewDistances, frequency, autoFlip, cull} = config;
  const {front, back, side} = viewDistances;
  return {
    name: `directed${autoFlip ? '_flip' : ''}${
      cull ? '_cull' : ''
    }_fsb-${front}-${side}-${back}_f${frequency}`,
    description:
      `Directed AI player with` +
      `${autoFlip ? ' auto-flip,' : ''}` +
      `${cull ? ' line-of-sight culling,' : ''}` +
      ` update frequency ${frequency},` +
      ` and view distances of ${front} front, ${side} side, ${back} back.`,
    wrapEnvironment: (innerEnv: GetPart<DriftRacerParts, 'environment'>) =>
      new DirectedAiPlayer(innerEnv, config),
    digestedStateSize:
      5 + getViewWidth(viewDistances) * getViewHeight(viewDistances),
    // actions: [0, 1].flatMap((accel) => [0, 1].map((turn) => [accel, turn])),
    // actionValueRanges: [
    //   {min: 0, max: 1}, // acceleration
    //   {min: 0, max: 1}, // steering
    // ],
  };
}

/**
 * An AI player that reorientates the map relative to the player
 * before passing the data to the AI model. This avoids having
 * situations that are effectively the same be presented differently
 * to the AI model just because they are rotated by some multiple of
 * 90 degrees.
 *
 * There are also some other features to reduce the amount that the
 * AI model needs to learn. See the `Config` type for more details.
 */
export class DirectedAiPlayer implements AiPlayer<DriftRacerParts> {
  private viewDistances: ViewDistances;
  private frequency: number;
  private autoFlip = false;
  private cull = false;

  constructor(
    private innerEnv: GetPart<DriftRacerParts, 'environment'>,
    config: Config,
  ) {
    this.viewDistances = config.viewDistances;
    this.frequency = config.frequency;
    this.autoFlip = config.autoFlip;
    this.cull = config.cull;
  }

  getVisibleState(): number[] {
    return this.gameStateToAiInput().aiInputs;
  }

  async step(action: number[]) {
    const {flip} = this.gameStateToAiInput();
    const adjustedAction = forceValidGameInputs(
      flip
        ? ([action[0], -action[1]] as const)
        : ([action[0], action[1]] as const),
    );
    let ticksToRun = this.frequency;
    const adjustedActions: DriftInput[] = [];
    while (ticksToRun > 0) {
      this.innerEnv.step(adjustedAction);
      adjustedActions.push(adjustedAction);
      ticksToRun -= 1;
    }
    return adjustedActions;
  }

  renderGameState(gameState: DriftState) {
    const {data} = this.getFlippedData(gameState);
    const tickMap = driftRacerEngineModule.createScenarioFromJson({
      width: getViewWidth(this.viewDistances),
      height: getViewHeight(this.viewDistances),
      startPosition: undefined,
      startAngle: data.playerAngle,
      cells: data.cells.map((distance) =>
        distance < INFINITE_DISTANCE ? 'empty' : 'wall',
      ),
    });
    const gameStateElem = createElem(null, 'div');
    const tickMapElem = createElem(gameStateElem, 'div', '', {
      cls: ['map_view'],
    });
    const lastSuccessfulOutcome =
      gameState && getLastSuccessfulOutcome(gameState);
    createElem(
      gameStateElem,
      'pre',
      '' +
        `pos: ${data.playerPosition.x.toFixed(
          2,
        )}, ${data.playerPosition.y.toFixed(2)}\n` +
        `ang: ${data.playerAngle.toFixed(2)}\n` +
        `mov: ${data.moveAngle.toFixed(2)}\n` +
        `spd: ${data.playerSpeed.toFixed(2)}\n` +
        `whl: ${lastSuccessfulOutcome?.wheelDistance.toFixed(2)}\n` +
        `dis: ${lastSuccessfulOutcome?.playerDistance}` +
        ` of ${lastSuccessfulOutcome?.totalDistance}`,
    );
    tickMapElem.appendChild(tickMap.renderUi());
    data.cells.forEach((distance, i) => {
      tickMap.cellElems[i].textContent = distance.toString();
    });
    const tickPlayer = new DriftVehicle(
      {
        x: this.viewDistances.side + 0.5 + data.playerPosition.x,
        y: this.viewDistances.front + 0.5 + data.playerPosition.y,
      },
      data.playerAngle - 90,
      {
        x: 0,
        y: 0,
      },
    );
    tickPlayer.renderUi(tickMapElem);
    return gameStateElem;
  }

  private gameStateToAiInput() {
    const {flip, data} = this.getFlippedData(
      nullThrows(this.innerEnv.getState()),
    );
    return {
      flip,
      aiInputs: [
        data.playerPosition.x,
        data.playerPosition.y,
        data.playerAngle,
        data.moveAngle,
        data.playerSpeed,
        ...data.cells,
      ],
    };
  }

  private getFlippedData(gameState: DriftState) {
    const relativeData = this.getRelativeData(gameState);
    const flip = this.shouldFlipData(relativeData);
    if (flip) {
      this.flipData(relativeData);
    }
    return {flip, data: relativeData};
  }

  private shouldFlipData(relativeData: RelativeData) {
    if (!this.autoFlip) {
      return false;
    }
    const width = getViewWidth(this.viewDistances);
    for (let yOffset = 0; yOffset <= this.viewDistances.front; yOffset++) {
      const xRight = this.viewDistances.side + 1;
      const xLeft = this.viewDistances.side - 1;
      const y = this.viewDistances.front - yOffset;
      const distanceRight =
        relativeData.cells[coordToIndex({x: xRight, y}, width)];
      const distanceLeft =
        relativeData.cells[coordToIndex({x: xLeft, y}, width)];
      const targetDistance = -1 - yOffset;
      if (distanceRight === targetDistance && distanceLeft !== targetDistance) {
        return true;
      }
    }
    return false;
  }

  private flipData(relativeData: RelativeData) {
    relativeData.cells = mirrorX(relativeData.cells, 3);
    relativeData.playerPosition.x *= -1;
    relativeData.playerAngle *= -1;
    relativeData.moveAngle *= -1;
  }

  private getRelativeData(gameState: DriftState) {
    const scenario = this.innerEnv.getScenario();

    // How many 90 degree turns to rotate the map to make it relative
    // to the direction the player is facing.
    const quarterTurns = Math.round(gameState.playerAngle / 90);
    // The player angle relative to the rotated map. 0 is straight
    // towards the cell in front of the player, negative to the left,
    // positive to the right. This will always be between -45 and 45.
    const playerAngle =
      normalizeModulo(gameState.playerAngle - quarterTurns * 90 + 180, 360) -
      180;
    // The player movement direction relative to the rotated map.
    // 0 is straight towards the cell in front of the player, negative
    // to the left, positive to the right.
    const moveAngle =
      normalizeModulo(
        gameState.playerMoveAngle - quarterTurns * 90 + 180,
        360,
      ) - 180;
    const playerCoord = floorCoord(gameState.playerPosition);
    // The player position within their cell and relative to the
    // rotated map. The center of the cell is (0,0).
    const playerPosition = rotateVectorByQuarterTurns(
      {
        x: gameState.playerPosition.x - playerCoord.x - 0.5,
        y: gameState.playerPosition.y - playerCoord.y - 0.5,
      },
      -1 - quarterTurns,
    );
    // The cropped and rotated view of the map relative to the player.
    // The values are the distance to the goal from the given cell.
    const cells = this.getRelativeCells(
      scenario,
      gameState.playerPosition,
      quarterTurns,
    );
    return {
      playerPosition,
      playerAngle,
      moveAngle,
      playerSpeed: gameState.playerSpeed * 100,
      cells,
    };
  }

  private getRelativeCells(
    scenario: GetPart<DriftRacerParts, 'scenario'>,
    position: Vec2d,
    quarterTurns: number,
  ) {
    const baseCoord = floorCoord(position);
    const relativeCells: number[] = [];
    const baseCell = scenario.getCell(baseCoord);
    const baseDistance = baseCell?.goalDistance ?? 0;
    const {front, back, side} = this.viewDistances;
    for (let x = front; x >= -back; x -= 1) {
      for (let y = -side; y <= side; y += 1) {
        const coord = rotateVectorByQuarterTurns({x, y}, quarterTurns);
        const cell = scenario.getCell({
          x: baseCoord.x + coord.x,
          y: baseCoord.y + coord.y,
        });
        const goalDistance = cell?.goalDistance ?? INFINITE_DISTANCE;
        const unculledDistance =
          goalDistance < INFINITE_DISTANCE
            ? goalDistance - baseDistance
            : goalDistance;
        // If the unculled distance (relative to the player position) is
        // lower than the distance from the player, then the cell is behind
        // a wall and should be culled if that option is enabled.
        const distance =
          this.cull && unculledDistance < -Math.abs(x) - Math.abs(y)
            ? INFINITE_DISTANCE
            : unculledDistance;
        relativeCells.push(distance);
      }
    }
    return relativeCells;
  }
}

type RelativeData = ReturnType<DirectedAiPlayer['getRelativeData']>;

function getViewWidth(viewDistances: ViewDistances) {
  return viewDistances.side * 2 + 1;
}

function getViewHeight(viewDistances: ViewDistances) {
  return viewDistances.front + viewDistances.back + 1;
}
