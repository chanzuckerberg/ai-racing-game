import {createElem, openDialog} from '../../utils/uiUtils';
import {
  TICK_DURATION,
  getLastSuccessfulOutcome,
  DriftInput,
} from '../../gameEngine/implementations/driftRacer/driftEnvironment';
import {GameManager, GameManagerApi} from '../gameManagerApi';
import {
  driftRacerEngineModule,
  DriftRacerParts,
} from '../../gameEngine/implementations/driftRacerEngine';
import {GetPart} from '../../utils/miscUtils';
import {ButtonStates, UserInput} from '../../utils/userInput';
import {BaseGameManager} from './baseGameManager';

export class DriftRacerManager
  extends BaseGameManager<DriftRacerParts, Button>
  implements GameManager<DriftRacerParts>
{
  private gameStatusElem: HTMLElement;
  private rollingAverageSpeed: number | undefined;

  constructor(elems: {
    mapElem: HTMLElement;
    gameStatusElem: HTMLElement;
    controlsElem: HTMLElement;
    playbackElem: HTMLElement;
    buttonInputsElem: HTMLElement;
    tickDataElem: HTMLElement;
  }) {
    super(elems, driftRacerEngineModule, new UserInput(BUTTONS), TICK_DURATION);
    this.gameStatusElem = elems.gameStatusElem;
    this.gameStatusElem.innerHTML = '&nbsp;';
    this.addGameListener(this.gameListener);
  }

  createDefaultScenario() {
    return driftRacerEngineModule.createScenarioFromSize(12, 12);
  }

  buttonStatesToAction(buttonStates: ButtonStates<Button>) {
    return [
      (buttonStates.ArrowUp ? 1 : 0) - (buttonStates.ArrowDown ? 1 : 0),
      (buttonStates.ArrowRight ? 1 : 0) - (buttonStates.ArrowLeft ? 1 : 0),
    ] as const;
  }

  private gameListener = {
    onStart: () => {
      this.rollingAverageSpeed = undefined;
    },

    onStep: (
      gameInstanceId: string,
      isInteractive: boolean,
      gameEngine: GetPart<DriftRacerParts, 'environment'>,
    ) => {
      const gameState = gameEngine.getState();
      this.updateRollingAverageSpeed(gameState.playerSpeed);
      if (isInteractive) {
        this.handleGameEnd(gameEngine.getState());
      }
      return null;
    },

    onUiUpdate: (
      gameInstanceId: string,
      isInteractive: boolean,
      gameEngine: GetPart<DriftRacerParts, 'environment'>,
      action: GetPart<DriftRacerParts, 'input'>,
    ) => {
      const gameState = gameEngine.getState();
      const buttonInputs = actionToButtonStates(action);
      this.renderGameStatusUi(gameState);
      this.renderButtonInputs(buttonInputs);
    },

    cleanUp: () => {},
  };

  private updateRollingAverageSpeed(speed: number) {
    if (this.rollingAverageSpeed == null) {
      this.rollingAverageSpeed = speed;
    } else {
      this.rollingAverageSpeed = this.rollingAverageSpeed * 0.85 + speed * 0.15;
    }
    return this.rollingAverageSpeed;
  }

  private renderButtonInputs(buttonInputs: Record<string, boolean>) {
    const buttonPositions: (Button | '')[][] = [
      ['', 'ArrowUp', ''],
      ['ArrowLeft', 'ArrowDown', 'ArrowRight'],
    ];
    const buttonLabels = {
      ArrowUp: '↑',
      ArrowLeft: '←',
      ArrowDown: '↓',
      ArrowRight: '→',
    };
    this._renderButtonInputs(buttonInputs, buttonPositions, buttonLabels);
  }

  private renderGameStatusUi(gameState: GetPart<DriftRacerParts, 'state'>) {
    const lastSuccessfulOutcome = getLastSuccessfulOutcome(gameState);
    this.gameStatusElem.innerHTML = '';
    createElem(
      this.gameStatusElem,
      'div',
      `SPEED: ${
        this.rollingAverageSpeed == null
          ? '??'
          : (this.rollingAverageSpeed * 10000).toFixed(0)
      }`,
    );
    createElem(
      this.gameStatusElem,
      'div',
      `TIME: ${this.getDisplayTime(gameState.elapsedTime)}`,
    );
    createElem(
      this.gameStatusElem,
      'div',
      `DISTANCE: ${lastSuccessfulOutcome.playerDistance} of ${lastSuccessfulOutcome.totalDistance}`,
    );
  }

  private getDisplayTime(elapsedTime: number) {
    return `${(elapsedTime / 1000).toFixed(2)}`;
  }

  private handleGameEnd(gameState: GetPart<DriftRacerParts, 'state'>) {
    switch (gameState.gameStatus) {
      case 'crashed': {
        openDialog(
          createElem(null, 'div', 'YOU CRASHED!', {cls: ['crash_text']}),
          () => this.startGameLoop(),
        );
        this.stopGameLoop();
        break;
      }
      case 'finished': {
        const dialogBody = createElem(null, 'div');
        createElem(dialogBody, 'div', 'YOU FINISHED!', {cls: ['finish_text']});
        createElem(
          dialogBody,
          'div',
          `TIME: ${this.getDisplayTime(gameState.elapsedTime)} seconds`,
        );
        openDialog(dialogBody, () => this.startGameLoop());
        this.stopGameLoop();
        break;
      }
    }
  }
}

const BUTTONS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'] as const;
type Button = (typeof BUTTONS)[number];

function actionToButtonStates(action: DriftInput): ButtonStates<Button> {
  return {
    ArrowUp: action[0] === 1,
    ArrowDown: action[0] === -1,
    ArrowLeft: action[1] === -1,
    ArrowRight: action[1] === 1,
  };
}

export const driftRacerManagerModule = {
  name: 'DriftRacer',
  description: 'A simple racing game with drifting physics.',
  createGameManager: (elems) => new DriftRacerManager(elems),
} as const satisfies GameManagerApi<DriftRacerParts>;
