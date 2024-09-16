import {AiManager} from './ui/aiManager';
import {GameManager} from './ui/gameManager';
import {nullThrows} from './utils/miscUtils';

window.onload = () => {
  const mapElem = nullThrows(document.getElementById('map'));
  const gameStatusElem = nullThrows(document.getElementById('game_status'));
  const controlsElem = nullThrows(document.getElementById('controls'));
  const playbackElem = nullThrows(document.getElementById('playback'));
  const buttonInputsElem = nullThrows(document.getElementById('inputs'));
  const tickDataElem = nullThrows(document.getElementById('tick_data'));
  const gameManager = new GameManager({
    mapElem,
    gameStatusElem,
    controlsElem,
    playbackElem,
    buttonInputsElem,
    tickDataElem,
  });
  const aiElem = nullThrows(document.getElementById('ai'));
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (globalThis as { [key: string]: any }).aiManager = new AiManager(gameManager, {aiElem, mapElem});
};
