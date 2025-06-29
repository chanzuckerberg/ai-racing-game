import type {GameEnvironment, GameEngineApi} from '../gameEngineApi';
import type {GetPart} from '../../utils/miscUtils';
import type {DriftInput, DriftState} from './driftRacer/driftEnvironment';
import {DriftEnvironment} from './driftRacer/driftEnvironment';
import {DriftMap} from './driftRacer/driftMap';

export const driftRacerEngineModule = {
  name: 'DriftRacer',
  shortName: 'drift',
  description: 'A simple racing game with drifting physics.',
  createEnvironment: (map: GetPart<DriftRacerParts, 'scenario'>) =>
    new DriftEnvironment(map),
  createScenarioFromJson: (jsonData: unknown) => DriftMap.fromJson(jsonData),
  createScenarioCopy: (map: GetPart<DriftRacerParts, 'scenario'>) =>
    map.clone(),
  createScenarioFromSize: (width: number, height: number) =>
    new DriftMap(width, height),
} as const;

driftRacerEngineModule satisfies GameEngineApi<DriftRacerParts>;

export type DriftRacerParts = {
  state: () => DriftState;
  scenario: () => DriftMap;
  input: () => DriftInput;
  environment: () => GameEnvironment<DriftRacerParts>;
};
