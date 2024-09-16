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

export class TestAiPlayer implements AiPlayer {
  
    constructor() {

    }
  
    async computeActionsFromGameState(
      tickOutcome: GameTickOutcome,
      gameMap: GameMap,
      aiModel: AiModelRunner,
    ) {

        const pos = tickOutcome.playerPosition;
        const dir = tickOutcome.playerMoveAngle;
        const distance = tickOutcome.playerDistance;

        return {
            ArrowUp: true,
            ArrowDown: false,
            ArrowLeft: false,
            ArrowRight: false,
          };

    }
  
    renderGameState(tickOutcome: GameTickOutcome, gameMap: GameMap) {
      return createElem(null, 'div');
    }
  
  }

export const testAiPlayer = new TestAiPlayer();
  
export const testAiPlayers = [{
      name: "testAI",
      description: "testing testing",
      createAiPlayer: () => new TestAiPlayer(),
      modelInputSize: 10,
    }];