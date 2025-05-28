import {JsonObject} from '../utils/typeUtils';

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
   * @returns the reward and whether a terminal state was reached
   */
  step(
    action: number[],
    metadata: JsonObject | undefined,
  ): Promise<{reward: number; done: boolean}>;

  getSummarizedScore(): number;
}

export interface AiEnvironmentSet {
  // TODO: Would it be cleaner to separate action specs (which are
  // constant) from the current environments (which can change)?
  actions: number[][];
  actionValueRanges: {min: number; max: number}[];

  next(): AiEnvironment | null;
  getOverallScore(): number;
  reset(): void;
}
