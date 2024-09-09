import {AiPlayer, AiModelRunner} from '../aiPlayerApi';
import {
  ButtonStates,
  GameTickOutcome,
  getLastSuccessfulOutcome,
} from '../../game/gameEngine';
import {GameMap, INFINITE_DISTANCE} from '../../game/gameMap';
import {PlayerObject} from '../../game/playerObject';
import {coordToIndex, mirrorX, Vec2d} from '../../utils/mathUtils';
import {
  normalizeModulo,
  floorCoord,
  rotateVectorByQuarterTurns,
} from '../../utils/mathUtils';
import {createElem} from '../../utils/uiUtils';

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
    viewDistances: {front: 1, back: 0, side: 1},
    frequency: 4,
    autoFlip: false,
    cull: false,
  }),
  createAiPlayerModule({
    viewDistances: {front: 1, back: 0, side: 1},
    frequency: 1,
    autoFlip: false,
    cull: false,
  }),
  createAiPlayerModule({
    viewDistances: {front: 1, back: 0, side: 1},
    frequency: 4,
    autoFlip: false,
    cull: true,
  }),
  createAiPlayerModule({
    viewDistances: {front: 1, back: 0, side: 1},
    frequency: 1,
    autoFlip: false,
    cull: true,
  }),
  createAiPlayerModule({
    viewDistances: {front: 2, back: 0, side: 1},
    frequency: 4,
    autoFlip: false,
    cull: true,
  }),
  createAiPlayerModule({
    viewDistances: {front: 2, back: 0, side: 1},
    frequency: 1,
    autoFlip: false,
    cull: true,
  }),
  createAiPlayerModule({
    viewDistances: {front: 1, back: 0, side: 1},
    frequency: 4,
    autoFlip: true,
    cull: false,
  }),
  createAiPlayerModule({
    viewDistances: {front: 1, back: 0, side: 1},
    frequency: 1,
    autoFlip: true,
    cull: false,
  }),
  createAiPlayerModule({
    viewDistances: {front: 1, back: 0, side: 1},
    frequency: 4,
    autoFlip: true,
    cull: true,
  }),
  createAiPlayerModule({
    viewDistances: {front: 1, back: 0, side: 1},
    frequency: 1,
    autoFlip: true,
    cull: true,
  }),
  createAiPlayerModule({
    viewDistances: {front: 2, back: 0, side: 1},
    frequency: 4,
    autoFlip: true,
    cull: true,
  }),
  createAiPlayerModule({
    viewDistances: {front: 2, back: 0, side: 1},
    frequency: 1,
    autoFlip: true,
    cull: true,
  }),
  createAiPlayerModule({
    viewDistances: {front: 2, back: 1, side: 1},
    frequency: 4,
    autoFlip: true,
    cull: true,
  }),
  createAiPlayerModule({
    viewDistances: {front: 2, back: 1, side: 1},
    frequency: 1,
    autoFlip: true,
    cull: true,
  }),
];

export function createAiPlayerModule(config: Config) {
  const {viewDistances, frequency, autoFlip, cull} = config;
  const {front, back, side} = viewDistances;
  return {
    name: `directed${autoFlip ? '_flip' : ''}${
      cull ? '_cull' : ''
    }_fsb-${front}-${side}-${back}_f${frequency}`,
    description:
      `Directed AI player with${autoFlip ? ' auto-flip,' : ''}` +
      ` view distance ${front} front, ${side} side, ${back} back,` +
      ` and update frequency ${frequency}.`,
    createAiPlayer: () => new DirectedAiPlayer(config),
    modelInputSize:
      5 + getViewWidth(viewDistances) * getViewHeight(viewDistances),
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
export class DirectedAiPlayer implements AiPlayer {
  private viewDistances: ViewDistances;
  private frequency: number;
  private lastButtonStates: ButtonStates = {};
  private ticksUntilUpdate = 0;
  private autoFlip = false;
  private cull = false;

  constructor(config: Config) {
    this.viewDistances = config.viewDistances;
    this.frequency = config.frequency;
    this.autoFlip = config.autoFlip;
    this.cull = config.cull;
  }

  async computeActionsFromGameState(
    tickOutcome: GameTickOutcome,
    gameMap: GameMap,
    aiModel: AiModelRunner,
  ) {
    if (this.ticksUntilUpdate > 0) {
      this.ticksUntilUpdate--;
      return this.lastButtonStates;
    }
    this.ticksUntilUpdate = this.frequency - 1;
    const {aiInputs, flip} = this.gameStateToAiInput(tickOutcome, gameMap);
    const aiOutputs = await aiModel.apply(aiInputs);
    const adjustedAiOutputs = flip
      ? [aiOutputs[0], aiOutputs[1], aiOutputs[3], aiOutputs[2]]
      : aiOutputs;
    this.lastButtonStates = this.aiOutputToGameInputs(adjustedAiOutputs);
    return this.lastButtonStates;
  }

  renderGameState(tickOutcome: GameTickOutcome, gameMap: GameMap) {
    const {data} = this.getFlippedData(tickOutcome, gameMap);
    const tickMap = GameMap.fromJson({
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
    const lastSuccessfulOutcome = getLastSuccessfulOutcome(tickOutcome);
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
        `whl: ${lastSuccessfulOutcome.wheelDistance.toFixed(2)}\n` +
        `dis: ${lastSuccessfulOutcome.playerDistance}` +
        ` of ${lastSuccessfulOutcome.totalDistance}`,
    );
    tickMap.renderUi(tickMapElem);
    data.cells.forEach((distance, i) => {
      tickMap.cellElems[i].textContent = distance.toString();
    });
    const tickPlayer = new PlayerObject(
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

  private gameStateToAiInput(tickOutcome: GameTickOutcome, gameMap: GameMap) {
    const {flip, data} = this.getFlippedData(tickOutcome, gameMap);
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

  private getFlippedData(tickOutcome: GameTickOutcome, gameMap: GameMap) {
    const relativeData = this.getRelativeData(tickOutcome, gameMap);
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

  private getRelativeData(tickOutcome: GameTickOutcome, gameMap: GameMap) {
    // How many 90 degree turns to rotate the map to make it relative
    // to the direction the player is facing.
    const quarterTurns = Math.round(tickOutcome.playerAngle / 90);
    // The player angle relative to the rotated map. 0 is straight
    // towards the cell in front of the player, negative to the left,
    // positive to the right. This will always be between -45 and 45.
    const playerAngle =
      normalizeModulo(tickOutcome.playerAngle - quarterTurns * 90 + 180, 360) -
      180;
    // The player movement direction relative to the rotated map.
    // 0 is straight towards the cell in front of the player, negative
    // to the left, positive to the right.
    const moveAngle =
      normalizeModulo(
        tickOutcome.playerMoveAngle - quarterTurns * 90 + 180,
        360,
      ) - 180;
    const playerCoord = floorCoord(tickOutcome.playerPosition);
    // The player position within their cell and relative to the
    // rotated map. The center of the cell is (0,0).
    const playerPosition = rotateVectorByQuarterTurns(
      {
        x: tickOutcome.playerPosition.x - playerCoord.x - 0.5,
        y: tickOutcome.playerPosition.y - playerCoord.y - 0.5,
      },
      -1 - quarterTurns,
    );
    // The cropped and rotated view of the map relative to the player.
    // The values are the distance to the goal from the given cell.
    const cells = this.getRelativeCells(
      gameMap,
      tickOutcome.playerPosition,
      quarterTurns,
    );
    return {
      playerPosition,
      playerAngle,
      moveAngle,
      playerSpeed: tickOutcome.playerSpeed * 100,
      cells,
    };
  }

  private getRelativeCells(
    gameMap: GameMap,
    position: Vec2d,
    quarterTurns: number,
  ) {
    const baseCoord = floorCoord(position);
    const relativeCells: number[] = [];
    const baseCell = gameMap.getCell(baseCoord);
    const baseDistance = baseCell?.goalDistance ?? 0;
    const {front, back, side} = this.viewDistances;
    for (let x = front; x >= -back; x -= 1) {
      for (let y = -side; y <= side; y += 1) {
        const coord = rotateVectorByQuarterTurns({x, y}, quarterTurns);
        const cell = gameMap.getCell({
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

  private aiOutputToGameInputs(aiOutputs: number[]) {
    return {
      ArrowUp: aiOutputToBoolean(aiOutputs[0]),
      ArrowDown: aiOutputToBoolean(aiOutputs[1]),
      ArrowLeft: aiOutputToBoolean(aiOutputs[2]),
      ArrowRight: aiOutputToBoolean(aiOutputs[3]),
    };
  }
}

type RelativeData = ReturnType<DirectedAiPlayer['getRelativeData']>;

function getViewWidth(viewDistances: ViewDistances) {
  return viewDistances.side * 2 + 1;
}

function getViewHeight(viewDistances: ViewDistances) {
  return viewDistances.front + viewDistances.back + 1;
}

function aiOutputToBoolean(aiOutput: number) {
  return aiOutput > 0.5;
}
