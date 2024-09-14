import {nullThrows, propHasValue} from '../utils/miscUtils';
import {
  createElem,
  formatDateTime,
  openSaveDialog,
  openDialog,
  createFileLoadButton,
} from '../utils/uiUtils';
import {
  Button,
  ButtonStates,
  TICK_DURATION,
  GameEngine,
  GameTickOutcome,
  getLastSuccessfulOutcome,
} from '../game/gameEngine';
import {GameMap, GameMapState} from '../game/gameMap';
import {UserInput} from '../game/userInput';

export class GameManager {
  gameMap: GameMap;
  gameEngine: GameEngine | undefined;
  renderGameStateFn:
    | ((
        tickOutcome: GameTickOutcome,
        gameMap: GameMap,
        playerType: string | undefined,
      ) => HTMLElement)
    | undefined;
  private playbackButton: HTMLElement;
  private pauseButton: HTMLElement;
  private gameLoop: number | undefined;
  private rollingAverageSpeed: number | undefined;
  private playSpeed: number | undefined;
  private playbackState:
    | {
        recording: ButtonStates[];
        gameMap: GameMap;
        gameEngine: GameEngine;
        playerType: string | undefined;
        tickIndex: number;
        timeoutId: number | undefined;
      }
    | undefined;

  constructor(
    private elems: {
      mapElem: HTMLElement;
      gameStatusElem: HTMLElement;
      controlsElem: HTMLElement;
      playbackElem: HTMLElement;
      buttonInputsElem: HTMLElement;
      tickDataElem: HTMLElement;
    },
    private userInput: UserInput = new UserInput(),
  ) {
    this.gameMap = new GameMap(12, 12);
    this.gameMap.renderUi(elems.mapElem);

    const startButton = createElem(elems.controlsElem, 'button', 'PLAY');
    startButton.onclick = () => {
      this.startGameLoop();
    };
    createFileLoadButton(
      elems.controlsElem,
      'LOAD MAP',
      async (files) => {
        const data = JSON.parse(await files[0].text());
        this.loadGameMap(data.gameMap ?? data.map ?? data);
      },
      {accept: '.driftmap'},
    );
    const saveButton = createElem(elems.controlsElem, 'button', 'SAVE MAP');
    saveButton.onclick = () =>
      openSaveDialog(
        JSON.stringify({
          filetype: 'driftmap',
          version: 1,
          gameMap: this.gameMap.toJson(),
        }),
        `map-${formatDateTime(new Date())}`,
        'driftmap',
      );
    const playbackControls = createElem(
      elems.playbackElem,
      'div',
      'PLAYBACK:',
      {
        cls: ['horiz_bar', 'baseline', 'compact'],
      },
    );
    createFileLoadButton(
      playbackControls,
      'LOAD',
      async (files) => {
        const data = JSON.parse(await files[0].text());
        this.loadGameMap(data.gameMap ?? data.map);
        await this.playRecording(data.recording, this.gameMap, data.playerType);
      },
      {accept: '.driftrec'},
    );
    this.playbackButton = createElem(playbackControls, 'button', '>', {
      cls: ['square_button'],
    });
    this.playbackButton.onclick = () => this.activatePlayback();
    this.pauseButton = createElem(playbackControls, 'button', '❘ ❘', {
      cls: ['square_button', 'hidden'],
    });
    this.pauseButton.onclick = () => this.pausePlayback();
    createElem(playbackControls, 'button', '<<', {
      cls: ['square_button'],
    }).onclick = () => this.rewindPlayback();
    createElem(playbackControls, 'button', '1/8', {
      cls: ['square_button'],
    }).onclick = () => this.setPlaySpeed(0.125);
    createElem(playbackControls, 'button', '1/4', {
      cls: ['square_button'],
    }).onclick = () => this.setPlaySpeed(0.25);
    createElem(playbackControls, 'button', '1x', {
      cls: ['square_button'],
    }).onclick = () => this.setPlaySpeed(1);
    createElem(playbackControls, 'button', '4x', {
      cls: ['square_button'],
    }).onclick = () => this.setPlaySpeed(3);
    createElem(playbackControls, 'button', '8x', {
      cls: ['square_button'],
    }).onclick = () => this.setPlaySpeed(8);
  }

  loadGameMap(state: GameMapState) {
    this.stopGameLoop();
    this.gameMap = GameMap.fromJson(state);
    this.gameMap.renderUi(this.elems.mapElem);
  }

  startGameLoop() {
    this.stopGameLoop();
    this.gameEngine?.clearPlayerUi();
    const gameMap = this.gameMap;
    if (!propHasValue(gameMap, 'startPosition')) {
      openDialog(
        'First load a map or set the start position by shift-clicking.',
      );
      return;
    }
    this.gameEngine = new GameEngine(gameMap);
    this.gameEngine?.renderPlayerUi(this.elems.mapElem);
    this.userInput.startListening();
    this.gameLoop = setInterval(() => {
      const userInput = nullThrows(this.userInput);
      const buttonInputs = userInput.getButtonsForFrame();
      const tickOutcome = nullThrows(this.gameEngine).runGameTick(buttonInputs);
      this.updateRollingAverageSpeed(tickOutcome.playerSpeed);
      userInput.startNewFrame();
      this.updateGameUi(this.gameEngine, tickOutcome, buttonInputs, undefined);
      this.handleGameEnd(tickOutcome);
    }, TICK_DURATION);
  }

  stopGameLoop() {
    this.userInput.stopListening();
    this.rollingAverageSpeed = undefined;
    if (this.gameLoop != null) {
      clearInterval(this.gameLoop);
      this.gameLoop = undefined;
    }
  }

  /** Set recording playback speed. */
  async setPlaySpeed(playSpeed: number) {
    this.playSpeed = playSpeed;
  }

  loadRecording(
    recording: ButtonStates[],
    gameMap: GameMap,
    playerType: string | undefined,
  ) {
    if (this.playbackState?.timeoutId != null) {
      clearTimeout(this.playbackState.timeoutId);
    }
    if (this.playbackState) {
      this.playbackState.gameEngine.clearPlayerUi();
    }
    this.playbackState = {
      recording,
      gameMap,
      gameEngine: new GameEngine(gameMap),
      playerType,
      tickIndex: 0,
      timeoutId: undefined,
    };
  }

  activatePlayback() {
    if (this.playbackState && this.playbackState.timeoutId == null) {
      this.stopGameLoop();
      this.gameEngine?.clearPlayerUi();
      this.playNextFrame();
    }
  }

  pausePlayback() {
    this.setPlaybackTimeout(undefined);
  }

  rewindPlayback() {
    if (this.playbackState) {
      this.setPlaybackTimeout(undefined);
      this.playbackState.tickIndex = 0;
      this.playbackState.gameEngine.clearPlayerUi();
      this.playbackState.gameEngine = new GameEngine(
        this.playbackState.gameMap,
      );
      this.activatePlayback();
    }
  }

  playRecording(
    recording: ButtonStates[],
    gameMap: GameMap,
    playerType: string | undefined,
  ) {
    this.loadRecording(recording, gameMap, playerType);
    this.activatePlayback();
  }

  private playNextFrame() {
    if (!this.playbackState) {
      return;
    }
    const {recording, gameEngine, playerType, tickIndex} = this.playbackState;

    const timePerTick = TICK_DURATION / (this.playSpeed ?? 1);
    const minTimePerFrame = 1000 / 120;
    const ticksToRun = Math.max(1, Math.ceil(minTimePerFrame / timePerTick));

    const timeoutId = setTimeout(
      () => this.playNextFrame(),
      Math.max(TICK_DURATION / 2, ticksToRun * timePerTick),
    );
    this.setPlaybackTimeout(timeoutId);

    const endIndex = Math.min(tickIndex + ticksToRun, recording.length);
    let buttonInputs: ButtonStates | undefined;
    let tickOutcome: GameTickOutcome | undefined;
    while (this.playbackState.tickIndex < endIndex) {
      buttonInputs = recording[this.playbackState.tickIndex];
      tickOutcome = gameEngine.runGameTick(buttonInputs);
      this.updateRollingAverageSpeed(tickOutcome.playerSpeed);
      this.playbackState.tickIndex++;
    }

    if (this.playbackState.tickIndex >= recording.length) {
      this.pausePlayback();
    }

    if (tickOutcome && buttonInputs) {
      this.updateGameUi(gameEngine, tickOutcome, buttonInputs, playerType);
    }
  }

  private updateRollingAverageSpeed(speed: number) {
    if (this.rollingAverageSpeed == null) {
      this.rollingAverageSpeed = speed;
    } else {
      this.rollingAverageSpeed = this.rollingAverageSpeed * 0.85 + speed * 0.15;
    }
    return this.rollingAverageSpeed;
  }

  private setPlaybackTimeout(timeoutId: number | undefined) {
    if (timeoutId == null) {
      this.playbackButton.classList.remove('hidden');
      this.pauseButton.classList.add('hidden');
    } else {
      this.playbackButton.classList.add('hidden');
      this.pauseButton.classList.remove('hidden');
    }
    if (this.playbackState) {
      // If there were somehow an unresolved pending timeout, we
      // don't want more than one running, so clear it.
      if (this.playbackState?.timeoutId != null) {
        clearTimeout(this.playbackState.timeoutId);
      }
      this.playbackState.timeoutId = timeoutId;
    }
  }

  private updateGameUi(
    gameEngine: GameEngine | undefined,
    tickOutcome: GameTickOutcome,
    buttonInputs: ButtonStates,
    playerType: string | undefined,
  ) {
    const lastSuccessfulOutcome = getLastSuccessfulOutcome(tickOutcome);
    gameEngine?.renderPlayerUi(this.elems.mapElem);
    this.renderGameStatusUi(tickOutcome);
    this.renderButtonInputs(buttonInputs);
    this.renderTickOutcomeUi(lastSuccessfulOutcome, playerType);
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
    this.elems.buttonInputsElem.innerHTML = '';
    for (const row of buttonPositions) {
      const rowElem = createElem(this.elems.buttonInputsElem, 'div', '', {
        cls: ['game_button_state_row'],
      });
      for (const button of row) {
        createElem(rowElem, 'div', (button && buttonLabels[button]) ?? '', {
          cls: [
            'game_button_state',
            button && buttonInputs[button] ? 'active' : '',
          ],
        });
      }
    }
  }

  private renderTickOutcomeUi(
    tickOutcome: GameTickOutcome,
    playerType: string | undefined,
  ) {
    this.elems.tickDataElem.innerHTML = '';
    if (this.renderGameStateFn) {
      this.elems.tickDataElem.appendChild(
        this.renderGameStateFn(tickOutcome, this.gameMap, playerType),
      );
    }
  }

  private renderGameStatusUi(tickOutcome: GameTickOutcome) {
    const lastSuccessfulOutcome = getLastSuccessfulOutcome(tickOutcome);
    this.elems.gameStatusElem.innerHTML = '';
    createElem(
      this.elems.gameStatusElem,
      'div',
      `SPEED: ${
        this.rollingAverageSpeed == null
          ? '??'
          : (this.rollingAverageSpeed * 10000).toFixed(0)
      }`,
    );
    createElem(
      this.elems.gameStatusElem,
      'div',
      `TIME: ${this.getDisplayTime(tickOutcome.elapsedTime)}`,
    );
    createElem(
      this.elems.gameStatusElem,
      'div',
      `DISTANCE: ${lastSuccessfulOutcome.playerDistance} of ${lastSuccessfulOutcome.totalDistance}`,
    );
  }

  private getDisplayTime(elapsedTime: number) {
    return `${(elapsedTime / 1000).toFixed(2)}`;
  }

  private handleGameEnd(tickOutcome: GameTickOutcome) {
    switch (tickOutcome.gameStatus) {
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
          `TIME: ${this.getDisplayTime(tickOutcome.elapsedTime)} seconds`,
        );
        openDialog(dialogBody, () => this.startGameLoop());
        this.stopGameLoop();
        break;
      }
    }
  }
}
