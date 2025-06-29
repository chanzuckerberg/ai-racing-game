import type {JsonObject} from '../utils/typeUtils';

export interface AiEnvironment {
  /**
   * @param metadata model metadata to inform possible state transformations
   * @returns the environment state in a format that can be fed to a model
   */
  getVisibleState(metadata: JsonObject | undefined): number[];

  /**
   * Run the environment for a single step.
   *
   * @param action the action to take
   * @param metadata model metadata to inform possible action transformations
   * @returns the reward and whether a terminal state was reached
   */
  step(
    action: number[],
    metadata: JsonObject | undefined,
  ): Promise<{reward: number; done: boolean}>;

  /**
   * @returns a fitness score for the players performance so far in this
   *   environment. This is not just a sum of rewards and may be
   *   calculated differently.
   */
  getSummarizedScore(): number;
}

export interface AiEnvironmentSet {
  // TODO: Would it be cleaner to separate action specs (which are
  // constant for a given AiPlayer) from the current environments
  // (which can change)?

  /**
   * Get the list of actions that can be taken in this environment
   * set. Each action is represented as an array of numbers, where
   * each number represents a different input to the game engine.
   */
  getActions(metadata: JsonObject | undefined): number[][];

  /**
   * Get the range of values for each of the inputs that define an
   * action. This informs how an AI model should scale its outputs.
   */
  getActionValueRanges(
    metadata: JsonObject | undefined,
  ): {min: number; max: number}[];

  /**
   * Get the number of values in the visible state that will be
   * exposed. This informs the AI model input size.
   */
  getVisibleStateSize(metadata: JsonObject | undefined): number;

  /**
   * Get the next environment in the set. This is used to iterate
   * through the environments for training.
   */
  next(): AiEnvironment | null;

  /**
   * Get the overall score for the set of environments. This is an
   * aggregation of the scores from each environment (but maybe not
   * a simple sum).
   */
  getOverallScore(): number;

  /**
   * Reset the environment set to the initial state. This is used
   * to start a new training session or iteration.
   */
  reset(): void;
}
