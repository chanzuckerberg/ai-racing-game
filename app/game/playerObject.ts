import {Vec2d} from '../utils/mathUtils';
import {degreesToRadians} from '../utils/mathUtils';
import {createElem} from '../utils/uiUtils';
import {CELL_SIZE} from './gameMap';

export class PlayerObject {
  playerElem: HTMLElement | undefined;

  constructor(
    public position: Vec2d,
    public angle: number = 0,
    public velocity: Vec2d = {x: 0, y: 0},
  ) {}

  renderUi(mapElem: HTMLElement) {
    if (!this.playerElem) {
      this.playerElem = createElem(mapElem, 'div', '', {cls: ['player']});
      createElem(this.playerElem, 'div', '', {cls: ['player_part1']});
      createElem(this.playerElem, 'div', '', {cls: ['player_part2']});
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
