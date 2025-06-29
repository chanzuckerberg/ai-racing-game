import type {GameEnvironment, GameEngineApi} from '../gameEngineApi';
import type {GetPart} from '../../utils/miscUtils';
import type {CartInput, CartState} from './cartPole/cartEnvironment';
import {CartEnvironment, CartScenario} from './cartPole/cartEnvironment';

export const cartPoleEngineModule = {
  name: 'CartPole',
  shortName: 'cart',
  description: 'A classic AI training game to balance a pole on a cart.',
  createEnvironment: (map: GetPart<CartPoleParts, 'scenario'>) =>
    new CartEnvironment(map),
  createScenarioFromJson: (jsonData: unknown) =>
    new CartScenario(jsonData as CartState),
  createScenarioCopy: (map: GetPart<CartPoleParts, 'scenario'>) =>
    new CartScenario(map.getState()),
} as const;

cartPoleEngineModule satisfies GameEngineApi<CartPoleParts>;

export type CartPoleParts = {
  state: () => CartState;
  scenario: () => CartScenario;
  input: () => CartInput;
  environment: () => GameEnvironment<CartPoleParts>;
};
