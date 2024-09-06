import {ButtonStates, GameTickOutcome} from '../game/gameEngine';
import {GameMap} from '../game/gameMap';

/**
 * An adapter between the GameEngine and ML model.
 * - Takes a game state (and an ML model) as input. Returns the
 *   buttons to press for the next frame of the game.
 * - Generally works by digesting key information from the game
 *   state to pass as an array of numbers to the ML model, and then
 *   interpreting the ML output array as the buttons to press. However,
 *   the implementation could be anything. It could even ignore the
 *   ML model and just have hard-coded logic to play the game.
 * - Can also return a view of the digested game state for rendering
 *   to a debug UI.
 */
export interface AiPlayer {
  computeActionsFromGameState: (
    tickOutcome: GameTickOutcome,
    gameMap: GameMap,
    aiModel: AiModelRunner,
  ) => Promise<ButtonStates>;
  renderGameState: (
    tickOutcome: GameTickOutcome,
    gameMap: GameMap,
  ) => HTMLElement;
}

export type AiModelRunner = {apply(inputs: number[]): Promise<number[]>};

/**
 * @see {@link AiPlayer}
 */
export type AiPlayerApi = {
  name: string;
  description?: string;
  createAiPlayer: () => AiPlayer;
  modelInputSize: number;
};
