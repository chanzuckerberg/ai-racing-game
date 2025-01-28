import {GameParts} from '../gameEngine/gameEngineApi';
import {GetPart} from '../utils/miscUtils';

/**
 * @see {@link AiPlayer}
 */
export type AiPlayerApi<Game extends GameParts<Game>> = {
  name: string;
  description?: string;
  wrapEnvironment: (innerEnv: GetPart<Game, 'environment'>) => AiPlayer<Game>;
  digestedStateSize: number;
};

/**
 * An adapter wraps a GameEngine to help AI play the game. This
 * can take a player inputs (e.g. from AI) and use them to perform
 * one or more game steps. Some AI players may pass the inputs
 * to the game engine as-is, while others may modify them. It's
 * even possible for an AI player to ignore the inputs and
 * just have hard-coded logic to play the game.
 */
export interface AiPlayer<Game extends GameParts<Game>> {
  step(gameInputs: GetPart<Game, 'input'>): Promise<GetPart<Game, 'input'>[]>;

  /**
   * Return a representation of the game state that can be passed to
   * an AI model. The state maybe to processed to provide a digested
   * view that's easier for an AI model to learn.
   */
  getVisibleState(): number[];

  /**
   * Return a view of the digested game state for rendering to
   * a debug UI.
   */
  renderGameState(gameState: GetPart<Game, 'state'>): HTMLElement;
}
