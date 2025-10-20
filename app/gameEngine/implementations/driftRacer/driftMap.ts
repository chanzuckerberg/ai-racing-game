import {DriftVehicle} from './driftVehicle';
import {
  assertArray,
  assertKnownString,
  assertNumber,
  assertRecord,
  notNullish,
} from '../../../utils/typeUtils';
import type {Vec2d} from '../../../utils/mathUtils';
import {vec2dFromJson} from '../../../utils/mathUtils';
import {
  coordToIndex,
  floorCoord,
  indexToCoord,
  normalizeModulo,
} from '../../../utils/mathUtils';
import {createElem} from '../../../utils/uiUtils';
import type {GameScenario} from '../../gameEngineApi';

export const CELL_SIZE = 48;
export const INFINITE_DISTANCE = 9999;
export const cellContents = ['empty', 'finish', 'wall'] as const;
export const cellContentsLookup = new Set(cellContents);
export type CellContent = (typeof cellContents)[number];

export class Cell {
  public goalDistance: number = INFINITE_DISTANCE;
  constructor(public coord: Vec2d, public content: CellContent = 'wall') {}

  setContent(content: CellContent) {
    this.content = content;
  }
}

export class DriftMap implements GameScenario {
  cells: Cell[];
  cellElems: HTMLElement[] = [];
  startPosition: Vec2d | undefined = undefined;
  startAngle: number = 0;
  htmlElem: HTMLElement;
  private showOverlay = true;
  private overlayElem: HTMLElement | undefined;

  constructor(public readonly width: number, public readonly height: number) {
    this.htmlElem = createElem(null, 'div', '', {cls: ['drift_map']});
    this.cells = new Array(width * height)
      .fill(0)
      .map((_, i) => new Cell(indexToCoord(i, width)));
  }

  static fromJson(data: unknown): DriftMap {
    const state = assertRecord(data);
    const gameMap = new DriftMap(
      assertNumber(state.width),
      assertNumber(state.height),
    );
    gameMap.showOverlay = false;
    gameMap.startPosition =
      state.startPosition == null
        ? undefined
        : vec2dFromJson(state.startPosition);
    gameMap.startAngle = assertNumber(state.startAngle ?? 0);
    const cells = assertArray(state.cells);
    for (let i = 0; i < gameMap.cells.length; i++) {
      const cellData = assertKnownString(cells[i], cellContentsLookup);
      gameMap.cells[i].setContent(cellData);
    }
    gameMap.updateDistances();
    return gameMap;
  }

  toJson() {
    return {
      width: this.width,
      height: this.height,
      startPosition: this.startPosition ?? null,
      startAngle: this.startAngle,
      cells: this.cells.map((cell) => cell.content),
    };
  }

  clone() {
    return DriftMap.fromJson(this.toJson());
  }

  getCell(location: Vec2d): Cell | undefined {
    const {x, y} = location;
    if (y < 0 || x < 0 || y >= this.height || x >= this.width) {
      return undefined;
    }
    return this.cells[coordToIndex(location, this.width)];
  }

  isPlayable(): boolean {
    return this.getStartCell() != null;
  }

  getStartCell() {
    return this.startPosition && this.getCell(floorCoord(this.startPosition));
  }

  renderUi() {
    this.htmlElem.innerHTML = '';
    if (this.showOverlay) {
      this.renderOverlay(this.htmlElem);
    }
    const gridElem = createElem(this.htmlElem, 'div', '', {cls: ['grid']});
    for (let y = 0; y < this.height; y++) {
      const rowElem = createElem(gridElem, 'div', '', {cls: ['row']});
      for (let x = 0; x < this.width; x++) {
        const cellIndex = coordToIndex({x, y}, this.width);
        const cell = this.getCell({x, y});
        if (cell != null) {
          this.cellElems[cellIndex] = this.renderCell(
            this.htmlElem,
            rowElem,
            cell,
          );
        }
      }
    }
    return this.htmlElem;
  }

  private renderOverlay(parentElem: HTMLElement) {
    this.overlayElem = createElem(parentElem, 'div', '', {
      cls: ['map_overlay'],
    });
    const messageElem = createElem(this.overlayElem, 'div', '', {
      cls: ['map_message'],
    });
    const titleElem = createElem(messageElem, 'div', '', {
      cls: ['title'],
    });
    createElem(titleElem, 'span', 'DriftRacer', {cls: ['title_name']});
    createElem(titleElem, 'span', '➤', {cls: ['title_dart']});
    createElem(
      messageElem,
      'div',
      'To edit the map, click a cell to switch between wall, open' +
        ' space and finish. Shift-click to set the start position' +
        ' and direction.',
    );
    createElem(messageElem, 'div', 'Use the arrow keys to play.');
  }

  private setCellContent(cell: Cell, content: CellContent) {
    cell.setContent(content);
    this.showOverlay = false;
    this.overlayElem?.classList.add('hidden');
  }

  private renderCell(mapElem: HTMLElement, rowElem: HTMLElement, cell: Cell) {
    const isEdgeCell =
      cell.coord.x === 0 ||
      cell.coord.y === 0 ||
      cell.coord.x === this.width - 1 ||
      cell.coord.y === this.height - 1;
    const cellElem = createElem(rowElem, 'div', '', {
      cls: ['cell', 'cell_' + cell.content, isEdgeCell ? 'cell_edge' : ''],
    });
    cell.setContent = (content: CellContent) => {
      cell.content = content;
      this.updateCellElem(cell, cellElem);
    };
    this.updateCellElem(cell, cellElem);

    cellElem.onclick = (event) => {
      // Don't allow editing of edge cells.
      if (isEdgeCell) {
        return;
      }
      const oldStartCell = this.getStartCell();
      if (event.shiftKey) {
        this.startPosition = {
          x: cell.coord.x + 0.5,
          y: cell.coord.y + 0.5,
        };
        if (oldStartCell) {
          this.setCellContent(oldStartCell, oldStartCell.content);
        }
        this.setCellContent(cell, 'empty');
        if (oldStartCell === cell) {
          this.startAngle = normalizeModulo(this.startAngle + 90, 360);
        }
        const playerHint = new DriftVehicle(
          this.startPosition,
          this.startAngle,
        );
        playerHint.renderUi(mapElem);
        setTimeout(() => playerHint.clearUi(), 200);
      } else if (oldStartCell !== cell) {
        switch (cell.content) {
          case 'empty':
            this.setCellContent(cell, 'finish');
            break;
          case 'wall':
            this.setCellContent(cell, 'empty');
            break;
          case 'finish':
            this.setCellContent(cell, 'wall');
            break;
        }
      }
      this.updateDistances();
    };

    return cellElem;
  }

  private updateCellElem(cell: Cell, cellElem: HTMLElement) {
    cellElem.classList.remove(
      'cell_empty',
      'cell_finish',
      'cell_wall',
      'cell_start',
    );
    cellElem.classList.add('cell_' + cell.content);
    if (
      this.startPosition != null &&
      Math.floor(this.startPosition.x) === cell.coord.x &&
      Math.floor(this.startPosition.y) === cell.coord.y
    ) {
      cellElem.classList.add('cell_start');
    }
  }

  private updateDistances() {
    this.cells.forEach((cell) => {
      cell.goalDistance = INFINITE_DISTANCE;
    });
    const finishCells = this.cells.filter((cell) => cell.content === 'finish');
    let distance = 0;
    let cellsToVisit = finishCells;
    while (cellsToVisit.length > 0) {
      const newCellsToVisit: Cell[] = [];
      cellsToVisit.forEach((cell) => {
        if (cell.goalDistance === INFINITE_DISTANCE) {
          cell.goalDistance = distance;
          newCellsToVisit.push(
            ...this.getAdjacentCells(cell.coord).filter(
              (adjCell) =>
                adjCell.content === 'empty' &&
                adjCell.goalDistance === INFINITE_DISTANCE,
            ),
          );
        }
      });
      cellsToVisit = newCellsToVisit;
      distance += 1;
    }
    this.cells.forEach((cell) => {
      const cellElem = this.cellElems[this.coordToIndex(cell.coord)];
      if (cellElem != null) {
        cellElem.textContent =
          cell.goalDistance < INFINITE_DISTANCE
            ? cell.goalDistance.toString()
            : '';
      }
    });
  }

  private getAdjacentCells(location: Vec2d): Cell[] {
    const {x, y} = location;
    const adjacentCoords = [
      {x: x - 1, y},
      {x: x + 1, y},
      {x, y: y - 1},
      {x, y: y + 1},
    ];
    return adjacentCoords
      .map((coord) => this.getCell(coord))
      .filter(notNullish);
  }

  private coordToIndex(coord: Vec2d): number {
    return coordToIndex(coord, this.width);
  }
}
