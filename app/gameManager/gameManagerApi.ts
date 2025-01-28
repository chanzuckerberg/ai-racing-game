import {GameParts} from '../gameEngine/gameEngineApi';
import {GetPart} from '../utils/miscUtils';

export type GameManagerApi<Game extends GameParts<Game>> = Readonly<{
  name: string;
  description: string;
  createGameManager: (elems: {
    mapElem: HTMLElement;
    gameStatusElem: HTMLElement;
    controlsElem: HTMLElement;
    playbackElem: HTMLElement;
    buttonInputsElem: HTMLElement;
    tickDataElem: HTMLElement;
  }) => GameManager<Game>;
}>;

/**
 * An interface for managing a game. Classes implementing this interface
 * will generally have a user-facing UI in addition to the programmatic
 * interface defined here.
 */
export interface GameManager<Game extends GameParts<Game>> {
  gameScenario: GetPart<Game, 'scenario'>;

  /** Load the given data as the active scenario to display and play. */
  loadGameScenario(data: unknown): void;

  /** Start an interactive game (for human player) on the active scenario. */
  startGameLoop(): void;

  /** Stop the interactive game currently running, if any. */
  stopGameLoop(): void;

  /** Set recording playback speed. */
  setPlaySpeed(playSpeed: number): Promise<void>;

  /** Set the active scenario and prepare the recording for playback. */
  loadRecording(
    recording: GetPart<Game, 'input'>[],
    gameScenario: GetPart<Game, 'scenario'>,
    playerType: string | undefined,
  ): void;

  /** Start/continue playback of the currently loaded recording. */
  activatePlayback(): void;

  /** Pause the playback currently running, if any. */
  pausePlayback(): void;

  /** Set the current playback (if any) back to the beginning. */
  rewindPlayback(): void;

  /** Set the active scenario and start playback of the recording. */
  playRecording(
    recording: GetPart<Game, 'input'>[],
    gameScenario: GetPart<Game, 'scenario'>,
    playerType: string | undefined,
  ): void;

  /**
   * Set a listener that will be called for game events, including
   * both interactive games and recording playbacks.
   */
  addGameListener(listener: GameListener<Game>): void;
}

export interface GameListener<Game extends GameParts<Game>> {
  onStart(
    gameInstanceId: string,
    isInteractive: boolean,
    gameEnvironment: GetPart<Game, 'environment'>,
  ): void;

  onStep(
    gameInstanceId: string,
    isInteractive: boolean,
    gameEnvironment: GetPart<Game, 'environment'>,
  ): void;

  onUiUpdate(
    gameInstanceId: string,
    isInteractive: boolean,
    gameEnvironment: GetPart<Game, 'environment'>,
    action: GetPart<Game, 'input'>,
    playerType: string | undefined,
  ): HTMLElement | void;

  cleanUp(
    gameInstanceId: string,
    isInteractive: boolean,
    gameEnvironment: GetPart<Game, 'environment'>,
  ): void;
}
