import {createElem, openDialog} from '../../utils/uiUtils';
import type {CartInput} from '../../gameEngine/implementations/cartPole/cartEnvironment';
import {
  getRandomState,
  CartScenario,
  TICK_DURATION,
} from '../../gameEngine/implementations/cartPole/cartEnvironment';
import type {GameManager, GameManagerApi} from '../gameManagerApi';
import type {CartPoleParts} from '../../gameEngine/implementations/cartPoleEngine';
import {cartPoleEngineModule} from '../../gameEngine/implementations/cartPoleEngine';
import type {GetPart} from '../../utils/miscUtils';
import type {ButtonStates} from '../../utils/userInput';
import {UserInput} from '../../utils/userInput';
import {BaseGameManager} from './baseGameManager';

export class CartPoleManager
  extends BaseGameManager<CartPoleParts, Button>
  implements GameManager<CartPoleParts>
{
  constructor(elems: {
    menuElem: HTMLElement;
    gameElem: HTMLElement;
    playbackElem: HTMLElement;
    inspectionElem: HTMLElement;
  }) {
    super(elems, cartPoleEngineModule, new UserInput(BUTTONS), TICK_DURATION);
    this.elems.statusElem.innerHTML = '&nbsp;';
    this.addGameListener(this.gameListener);
  }

  createDefaultScenario() {
    return new CartScenario(getRandomState());
  }

  buttonStatesToAction(buttonStates: ButtonStates<Button>) {
    return (buttonStates.ArrowRight ? 1 : 0) - (buttonStates.ArrowLeft ? 1 : 0);
  }

  private gameListener = {
    onStart: () => {},

    onStep: (
      gameInstanceId: string,
      isInteractive: boolean,
      gameEngine: GetPart<CartPoleParts, 'environment'>,
    ) => {
      if (isInteractive) {
        this.handleGameEnd(gameEngine.getState());
      }
      return null;
    },

    onUiUpdate: (
      gameInstanceId: string,
      isInteractive: boolean,
      gameEngine: GetPart<CartPoleParts, 'environment'>,
      action: GetPart<CartPoleParts, 'input'>,
    ) => {
      const gameState = gameEngine.getState();
      const buttonInputs = actionToButtonStates(action);
      this.renderGameStatusUi(gameState);
      this.renderButtonInputs(buttonInputs);
    },

    cleanUp: () => {},
  };

  private renderButtonInputs(buttonInputs: Record<string, boolean>) {
    const buttonPositions: (Button | '')[][] = [['ArrowLeft', 'ArrowRight']];
    const buttonLabels = {
      ArrowLeft: '←',
      ArrowRight: '→',
    };
    this._renderButtonInputs(buttonInputs, buttonPositions, buttonLabels);
  }

  private renderGameStatusUi(gameState: GetPart<CartPoleParts, 'state'>) {
    this.elems.statusElem.innerHTML = '';
    createElem(
      this.elems.statusElem,
      'div',
      `SPEED: ${(gameState.xDot * 100).toFixed(0)}`,
    );
  }

  private handleGameEnd(gameState: GetPart<CartPoleParts, 'state'>) {
    if (gameState.isDone) {
      const dialogBody = createElem(null, 'div');
      createElem(dialogBody, 'div', 'GAME OVER', {cls: ['crash_text']});
      openDialog(dialogBody, () => this.startGameLoop());
      this.stopGameLoop();
    }
  }
}

const BUTTONS = ['ArrowLeft', 'ArrowRight'] as const;
type Button = (typeof BUTTONS)[number];

function actionToButtonStates(action: CartInput): ButtonStates<Button> {
  return {
    ArrowLeft: action === -1,
    ArrowRight: action === 1,
  };
}

export const cartPoleManagerModule = {
  name: 'CartPole',
  description: 'A pole balancing game classically used to demo AI.',
  createGameManager: (elems) => new CartPoleManager(elems),
} as const satisfies GameManagerApi<CartPoleParts>;
