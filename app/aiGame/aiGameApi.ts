import type {AiEnvironmentSet, AiEnvironment} from '../aiEngine/aiEnvironment';
import type {AiPlayerApi} from '../aiPlayer/aiPlayerApi';
import type {GameEngineApi, GameParts} from '../gameEngine/gameEngineApi';
import type {GetPart} from '../utils/miscUtils';
import type {JsonObject} from '../utils/typeUtils';

export type AiGameApi<Game extends GameParts<Game>> = Readonly<{
  name: string;
  description: string;
  getGameEngineModule: () => GameEngineApi<Game>;

  /**
   * Given state information from the game engine, return the
   * fitness score. The fitness score is a number that represents
   * how well the player did in the game. The higher the number,
   * the better. Changes to this calculation can have a big impact
   * on the AI training process.
   */
  calculateFitnessFromGameState: (gameState: GetPart<Game, 'state'>) => number;
  calculateRewardFromGameState: (gameState: GetPart<Game, 'state'>) => number;
  createEnvironmentSet: (
    scenarios: GetPart<Game, 'scenario'>[],
  ) => AiEnvironmentSet;
  createEnvironment: (
    scenario: GetPart<Game, 'scenario'>,
  ) => AiGameEnvironment<Game>;
  /**
   * @param name The unique name of the AI player module.
   * @returns The AI player module with the given name, or undefined if not found.
   */
  getAiPlayerModule: (
    name: string | undefined,
  ) => AiPlayerApi<Game> | undefined;
  getPlayerTypeFromMetadata(
    metadata: JsonObject | undefined,
  ): string | undefined;
  /**
   * The list of known AI players that can be used.
   */
  aiPlayers: AiPlayerApi<Game>[];
}>;

export interface AiGameEnvironment<Game extends GameParts<Game>>
  extends AiEnvironment {
  getLatestActions(): GetPart<Game, 'input'>[];
}
