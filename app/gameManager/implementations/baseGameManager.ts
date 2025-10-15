/* eslint-disable @typescript-eslint/no-unused-vars */
import type {Timeout} from '../../utils/miscUtils';
import {generateId} from '../../utils/miscUtils';
import {nullThrows} from '../../utils/typeUtils';
import {
  createElem,
  formatDateTime,
  openSaveDialog,
  openDialog,
  createFileLoadButton,
} from '../../utils/uiUtils';
import type {GameListener, GameManager} from '../gameManagerApi';
import type {GetPart} from '../../utils/miscUtils';
import type {ButtonStates} from '../../utils/userInput';
import {UserInput} from '../../utils/userInput';
import type {GameEngineApi, GameParts} from '../../gameEngine/gameEngineApi';

export type PlaybackState<Game extends GameParts<Game>> = {
  recording: GetPart<Game, 'input'>[];
  scenario: GetPart<Game, 'scenario'>;
  gameEngine: GetPart<Game, 'environment'>;
  playerType: string | undefined;
  tickIndex: number;
  timeoutId: Timeout | undefined;
  gameInstanceId: string;
};

export class BaseGameManager<
  Game extends GameParts<Game>,
  Button extends string,
> implements Partial<GameManager<Game>>
{
  _unplayableMessage =
    'Current scenario is not playable. First' +
    ' load a valid scenario or edit the current one.';
  gameScenario: GetPart<Game, 'scenario'>;
  gameEnvironment: GetPart<Game, 'environment'> | undefined;
  private gameInstanceId: string | undefined;
  private playbackButton: HTMLElement;
  private pauseButton: HTMLElement;
  private gameLoop: Timeout | undefined;
  private playSpeed: number | undefined;
  private playbackState: PlaybackState<Game> | undefined;
  private gameListeners: GameListener<Game>[] = [];
  elems: {
    menuElem: HTMLElement;
    statusElem: HTMLElement;
    scenarioElem: HTMLElement;
    playbackElem: HTMLElement;
    buttonInputsElem: HTMLElement;
    tickDataElem: HTMLElement;
  };

  createDefaultScenario(): GetPart<Game, 'scenario'> {
    throw new Error('Method not implemented.');
  }

  buttonStatesToAction(
    buttonStates: ButtonStates<Button>,
  ): GetPart<Game, 'input'> {
    throw new Error('Method not implemented.');
  }

  constructor(
    elems: {
      menuElem: HTMLElement;
      gameElem: HTMLElement;
      playbackElem: HTMLElement;
      inspectionElem: HTMLElement;
    },
    private gameEngineModule: GameEngineApi<Game>,
    private userInput: UserInput<Button>,
    private tickDuration: number,
  ) {
    for (const elem of Object.values(elems)) {
      elem.innerHTML = '';
    }

    const inspectionBarElem = createElem(elems.inspectionElem, 'div', '', {
      cls: ['horiz_bar'],
    });
    const buttonInputsElem = createElem(inspectionBarElem, 'div', '');
    const tickDataElem = createElem(inspectionBarElem, 'div', '');

    const statusElem = createElem(elems.gameElem, 'div', '', {
      cls: ['game_status', 'horiz_bar'],
    });
    const scenarioElem = createElem(elems.gameElem, 'div', '', {cls: ['map']});

    this.elems = {
      ...elems,
      statusElem,
      scenarioElem,
      buttonInputsElem,
      tickDataElem,
    };

    this.gameScenario = this.createDefaultScenario();
    this._renderScenarioUi();

    const startButton = createElem(elems.menuElem, 'button', 'PLAY');
    startButton.onclick = () => {
      this.startGameLoop();
    };
    createFileLoadButton(
      elems.menuElem,
      'LOAD MAP',
      async (files) => {
        const data = JSON.parse(await files[0].text());
        this.loadGameScenario(data.scenario ?? data.gameMap);
      },
      {accept: '.mixmap'},
    );
    const saveButton = createElem(elems.menuElem, 'button', 'SAVE MAP');
    saveButton.onclick = () =>
      openSaveDialog(
        JSON.stringify({
          fileType: 'mixmap',
          version: 1,
          gameType: this.gameEngineModule.shortName,
          scenario: this.gameScenario.toJson(),
        }),
        `map-${formatDateTime(new Date())}`,
        this.gameEngineModule.shortName + '.mixmap',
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
        this.loadGameScenario(data.scenario ?? data.gameMap);
        this.playRecording(data.recording, this.gameScenario, data.playerType);
      },
      {accept: '.mixrec'},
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
    }).onclick = () => this.setPlaySpeed(4);
    createElem(playbackControls, 'button', '8x', {
      cls: ['square_button'],
    }).onclick = () => this.setPlaySpeed(8);
  }

  addGameListener(listener: GameListener<Game>) {
    this.gameListeners.push(listener);
  }

  loadGameScenario(state: unknown) {
    this.stopGameLoop();
    this.gameScenario = this.gameEngineModule.createScenarioFromJson(state);
    this._renderScenarioUi();
  }

  startGameLoop() {
    this.stopGameLoop();
    if (this.gameInstanceId && this.gameEnvironment) {
      for (const listener of this.gameListeners) {
        listener.cleanUp(this.gameInstanceId, true, this.gameEnvironment);
      }
    }
    this.gameEnvironment?.clearUiState();
    if (!this.gameScenario.isPlayable()) {
      openDialog(this._unplayableMessage);
      return;
    }
    this.gameEnvironment = this.gameEngineModule.createEnvironment(
      this.gameScenario,
    );
    this.userInput.startListening();
    const gameInstanceId = (this.gameInstanceId = generateId());
    for (const listener of this.gameListeners) {
      listener.onStart(gameInstanceId, true, this.gameEnvironment);
    }
    this.gameEnvironment.renderUiState();
    let gameStarted = false;
    this.gameLoop = setInterval(() => {
      const gameEnvironment = nullThrows(this.gameEnvironment);
      const userInput = nullThrows(this.userInput);
      const buttonInputs = userInput.getButtonsForFrame();
      gameStarted = gameStarted || Object.values(buttonInputs).some((v) => v);
      if (!gameStarted) {
        return;
      }
      const gameInputs = this.buttonStatesToAction(buttonInputs);
      gameEnvironment.step(gameInputs);
      userInput.startNewFrame();
      for (const listener of this.gameListeners) {
        listener.onStep(gameInstanceId, true, gameEnvironment);
      }
      gameEnvironment.renderUiState();
      this.elems.tickDataElem.innerHTML = '';
      for (const listener of this.gameListeners) {
        const elem = listener.onUiUpdate(
          gameInstanceId,
          true,
          gameEnvironment,
          gameInputs,
          undefined,
        );
        if (elem) {
          this.elems.tickDataElem.appendChild(elem);
        }
      }
    }, this.tickDuration);
  }

  stopGameLoop() {
    this.userInput.stopListening();
    if (this.gameLoop != null) {
      clearInterval(this.gameLoop);
      this.gameLoop = undefined;
    }
  }

  /** Set recording playback speed. */
  async setPlaySpeed(playSpeed: number) {
    this.playSpeed = playSpeed;
  }

  cleanUpPlayback() {
    this.setPlaybackTimeout(undefined);
    if (this.playbackState) {
      this.playbackState.gameEngine.clearUiState();
      for (const listener of this.gameListeners) {
        listener.cleanUp(
          this.playbackState.gameInstanceId,
          false,
          this.playbackState.gameEngine,
        );
      }
    }
  }

  loadRecording(
    recording: GetPart<Game, 'input'>[],
    scenario: GetPart<Game, 'scenario'>,
    playerType: string | undefined,
  ) {
    this.cleanUpPlayback();
    this.playbackState = {
      recording,
      scenario,
      gameEngine: this.gameEngineModule.createEnvironment(scenario),
      playerType,
      tickIndex: 0,
      timeoutId: undefined,
      gameInstanceId: generateId(),
    };
  }

  activatePlayback() {
    if (this.playbackState && this.playbackState.timeoutId == null) {
      this.stopGameLoop();
      this.gameEnvironment?.clearUiState();
      for (const listener of this.gameListeners) {
        listener.onStart(
          this.playbackState.gameInstanceId,
          false,
          this.playbackState.gameEngine,
        );
      }
      this.playNextFrame();
    }
  }

  pausePlayback() {
    this.setPlaybackTimeout(undefined);
  }

  rewindPlayback() {
    if (this.playbackState) {
      this.cleanUpPlayback();
      this.playbackState.tickIndex = 0;
      this.playbackState.gameEngine = this.gameEngineModule.createEnvironment(
        this.playbackState.scenario,
      );
      this.playbackState.gameInstanceId = generateId();
      this.activatePlayback();
    }
  }

  playRecording(
    recording: GetPart<Game, 'input'>[],
    scenario: GetPart<Game, 'scenario'>,
    playerType: string | undefined,
  ) {
    this.loadRecording(recording, scenario, playerType);
    this.activatePlayback();
  }

  private playNextFrame() {
    if (!this.playbackState) {
      return;
    }
    const {recording, gameEngine, playerType, tickIndex, gameInstanceId} =
      this.playbackState;

    const timePerTick = this.tickDuration / (this.playSpeed ?? 1);
    const minTimePerFrame = 1000 / 120;
    const ticksToRun = Math.ceil(minTimePerFrame / timePerTick);

    const timeoutId = setTimeout(
      () => this.playNextFrame(),
      ticksToRun * timePerTick,
    );
    this.setPlaybackTimeout(timeoutId);

    const endIndex = Math.min(tickIndex + ticksToRun, recording.length);
    let gameInputs: GetPart<Game, 'input'> | undefined;
    let gameState: GetPart<Game, 'state'> | undefined;
    while (this.playbackState.tickIndex < endIndex) {
      gameInputs = recording[this.playbackState.tickIndex];
      gameState = gameEngine.step(gameInputs);
      for (const listener of this.gameListeners) {
        listener.onStep(gameInstanceId, false, gameEngine);
      }
      this.playbackState.tickIndex++;
    }

    if (this.playbackState.tickIndex >= recording.length) {
      this.pausePlayback();
    }

    if (gameState && gameInputs) {
      gameEngine.renderUiState();
      this.elems.tickDataElem.innerHTML = '';
      for (const listener of this.gameListeners) {
        const elem = listener.onUiUpdate(
          gameInstanceId,
          false,
          gameEngine,
          gameInputs,
          playerType,
        );
        if (elem) {
          this.elems.tickDataElem.appendChild(elem);
        }
      }
    }
  }

  private setPlaybackTimeout(timeoutId: Timeout | undefined) {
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

  _renderButtonInputs(
    buttonInputs: Record<string, boolean>,
    buttonPositions: (Button | '')[][],
    buttonLabels: Record<Button, string>,
  ) {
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

  _renderScenarioUi() {
    const mapUi = this.gameScenario.renderUi() ?? createElem(null, 'div');
    this.elems.scenarioElem.innerHTML = '';
    this.elems.scenarioElem.appendChild(mapUi);
  }
}
