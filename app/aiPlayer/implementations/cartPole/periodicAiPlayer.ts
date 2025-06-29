import type {
  CartInput,
  CartState,
} from '../../../gameEngine/implementations/cartPole/cartEnvironment';
import type {GetPart} from '../../../utils/miscUtils';
import {createElem} from '../../../utils/uiUtils';
import type {AiPlayer, AiPlayerApi} from '../../aiPlayerApi';
import type {CartPoleParts} from '../../../gameEngine/implementations/cartPoleEngine';

export type Config = {
  /** How many ticks to wait between updating the AI player's actions.
   * Larger values make the AI player slower to react but make running
   * (and thus training) the AI faster. */
  frequency: number;
};

export const periodicAiPlayers = [
  createAiPlayerModule({
    frequency: 1,
  }),
  createAiPlayerModule({
    frequency: 2,
  }),
  createAiPlayerModule({
    frequency: 4,
  }),
  createAiPlayerModule({
    frequency: 8,
  }),
];

export function createAiPlayerModule(
  config: Config,
): AiPlayerApi<CartPoleParts> {
  const {frequency} = config;
  return {
    name: `periodic_f${frequency}`,
    description: `Periodic-controlled AI player update frequency ${frequency}.`,
    wrapEnvironment: (innerEnv: GetPart<CartPoleParts, 'environment'>) =>
      new PeriodicAiPlayer(innerEnv, config),
    digestedStateSize: 4,
  };
}

export class PeriodicAiPlayer implements AiPlayer<CartPoleParts> {
  private frequency: number;

  constructor(
    private innerEnv: GetPart<CartPoleParts, 'environment'>,
    config: Config,
  ) {
    this.frequency = config.frequency;
  }

  getVisibleState(): number[] {
    return this.gameStateToAiInput().aiInputs;
  }

  async step(action: number[]) {
    let ticksToRun = this.frequency;
    const actions: CartInput[] = [];
    while (ticksToRun > 0) {
      this.innerEnv.step(action[0]);
      actions.push(action[0]);
      ticksToRun -= 1;
    }
    return actions;
  }

  renderGameState(gameState: CartState) {
    const data = gameState;
    const gameStateElem = createElem(null, 'div');
    createElem(
      gameStateElem,
      'pre',
      '' +
        `   x: ${data.x.toFixed(2)}\n` +
        `xdot: ${data.xDot.toFixed(2)}\n` +
        `   t: ${data.theta.toFixed(2)}\n` +
        `tdot: ${data.thetaDot.toFixed(2)}\n`,
    );
    return gameStateElem;
  }

  private gameStateToAiInput() {
    const data = this.innerEnv.getState();
    return {
      aiInputs: [data.x, data.xDot, data.theta, data.thetaDot],
    };
  }
}
