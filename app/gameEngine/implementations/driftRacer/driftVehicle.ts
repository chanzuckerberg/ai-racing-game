import type {Vec2d} from '../../../utils/mathUtils';
import {degreesToRadians} from '../../../utils/mathUtils';
import {createElem} from '../../../utils/uiUtils';
import {CELL_SIZE} from './driftMap';

export class DriftVehicle {
  playerElem: HTMLElement | undefined;
  public crashed = false;

  constructor(
    public position: Vec2d,
    public angle: number = 0,
    public velocity: Vec2d = {x: 0, y: 0},
  ) {}

  renderUi(mapElem: HTMLElement) {
    if (!this.playerElem) {
      this.playerElem = createElem(mapElem, 'div', '', {
        cls: ['player', this.crashed ? 'player_crash' : ''],
      });
      createElem(this.playerElem, 'div', '', {cls: ['player_part1']});
      createElem(this.playerElem, 'div', '', {cls: ['player_part2']});
    }
    if (this.crashed) {
      this.playerElem.classList.add('player_crash');
    } else {
      this.playerElem.classList.remove('player_crash');
    }
    this.playerElem.style.transform = `
      translateX(${this.position.x * CELL_SIZE}px)
      translateY(${this.position.y * CELL_SIZE}px)
      rotate(${degreesToRadians(this.angle) + Math.PI / 2}rad)
    `;
  }

  clearUi() {
    this.playerElem?.remove();
  }
}
