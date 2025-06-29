import type {GetPart} from '../utils/miscUtils';
import type {JsonObject} from '../utils/typeUtils';

// While `Readonly` makes sense here, another reason for having it
// is just to have the value be something more than a bare object
// type. Without *some* kind of wrapper, Typescript can get overly
// picky and give a type error on code such as ...
// ```
// export function fn<
//   Game1 extends GameParts<Game1>,
//   Game2 extends GameParts<Game1 & Game2>,
// >(g: GameEngineApi<Game2>): GameEngineApi<Game1> {
//   return g;
// }
// ```
// ... even though the `extra` field is not even used.
//
export type GameEngineApi<Parts extends GameParts<Parts>> = Readonly<{
  name: string;
  shortName: string;
  description: string;
  createEnvironment: (
    scenario: GetPart<Parts, 'scenario'>,
  ) => GetPart<Parts, 'environment'>;
  createScenarioFromJson: (jsonData: unknown) => GetPart<Parts, 'scenario'>;
  createScenarioCopy: (
    scenario: GetPart<Parts, 'scenario'>,
  ) => GetPart<Parts, 'scenario'>;
}>;

// The `SubType extends GameParts<SubType>` technique allows accurately
// typed properties such as `environment: () => GameEnvironment<SubType>`.
// The use of functions for types is also intentional to work better
// with Typescript's type system.
export type GameParts<SubType extends GameParts<SubType>> = {
  state: () => GameState;
  scenario: () => GameScenario;
  input: () => GameInputs;
  environment: () => GameEnvironment<SubType>;
};

/**
 * A game environment that responds to player input (for example,
 * updating the current state based on physics calculations).
 */
export type GameEnvironment<Parts extends GameParts<Parts>> = {
  step(gameInputs: GetPart<Parts, 'input'>): GetPart<Parts, 'state'>;
  getScenario(): GetPart<Parts, 'scenario'>;
  getState(): GetPart<Parts, 'state'>;
  getLastValidState(): GetPart<Parts, 'state'>;
  renderUiState(): void;
  clearUiState(): void;
};

/** A game map and/or starting condition. */
export type GameScenario = {
  toJson(): JsonObject;
  renderUi(): HTMLElement | undefined;
  isPlayable(): boolean;
};

/** The current state of the game (e.g. player position, etc). */
export type GameState = unknown;

/** Player input state for a single frame step. */
export type GameInputs = unknown;
