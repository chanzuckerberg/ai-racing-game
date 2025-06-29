import type {AiGameApi} from './aiGame/aiGameApi';
import {cartPoleAiModule} from './aiGame/implementations/cartPoleAi';
import {driftRacerAiModule} from './aiGame/implementations/driftRacerAi';
import {AiManager} from './aiManager/aiManager';
import type {GameParts} from './gameEngine/gameEngineApi';
import type {CartPoleParts} from './gameEngine/implementations/cartPoleEngine';
import type {DriftRacerParts} from './gameEngine/implementations/driftRacerEngine';
import type {GameManager, GameManagerApi} from './gameManager/gameManagerApi';
import {cartPoleManagerModule} from './gameManager/implementations/cartPoleManager';
import {driftRacerManagerModule} from './gameManager/implementations/driftRacerManager';
import {nullThrows} from './utils/typeUtils';
import {createElem, openDialog} from './utils/uiUtils';

// Everything needed to set up the game and AI systems for a given game type.
type GameApis<Game extends GameParts<Game>> = {
  ui: GameManagerApi<Game>;
  ai: AiGameApi<Game>;
  createManagerUis: () => {
    gameManager: GameManager<Game>;
    aiManager: AiManager<Game>;
  };
};

window.onload = () => {
  const gameSelectorElem = nullThrows(document.getElementById('game_selector'));
  const menuElem = nullThrows(document.getElementById('game_menu'));
  const gameElem = nullThrows(document.getElementById('game'));
  const playbackElem = nullThrows(document.getElementById('playback'));
  const inspectionElem = nullThrows(document.getElementById('inspect'));
  const aiElem = nullThrows(document.getElementById('ai'));

  function createManagerUis<Game extends GameParts<Game>>(
    gameApi: GameApis<Game>,
  ) {
    const gameManager = gameApi.ui.createGameManager({
      menuElem,
      gameElem,
      playbackElem,
      inspectionElem,
    });
    const aiManager = new AiManager(gameManager, gameApi.ai, {aiElem});
    return {gameManager, aiManager};
  }

  // To make Typescript typing work better, each entry here is a bundle
  // of things that vary based in the game type. That way, within
  // each entry, we know exactly what game type we're dealing with.
  // If we instead had a list of just game modules and chose one
  // based on some input like the name, then the resulting type for the
  // chosen entry would be a union of all the types in the array rather
  // than a specific one, which can cause typing problems in some cases.
  const gameApis = [
    {
      ui: driftRacerManagerModule,
      ai: driftRacerAiModule,
      createManagerUis() {
        return createManagerUis(this);
      },
    } as GameApis<DriftRacerParts>,
    {
      ui: cartPoleManagerModule,
      ai: cartPoleAiModule,
      createManagerUis() {
        return createManagerUis(this);
      },
    } as GameApis<CartPoleParts>,
  ] as const;

  let gameTypeIndex = 0;
  let aiManager = gameApis[gameTypeIndex].createManagerUis().aiManager;

  const gameMenuButton = createElem(gameSelectorElem, 'button', '≡', {
    tip: 'Select the game to play.',
  });
  gameMenuButton.onclick = async () => {
    openDialog(
      (close) => {
        const gameTypeList = createElem(null, 'div', '', {
          cls: ['vert_bar', 'compact'],
        });
        const overviewElem = createElem(gameTypeList, 'div');
        createElem(overviewElem, 'h1', 'MixMatch AI Games');
        createElem(
          overviewElem,
          'p',
          'MixMatch AI is a system of APIs and user interfaces for' +
            ' connecting various AIs with various games and training the' +
            ' AI to play the games. This is for learning and exploration.' +
            ' Nothing here is intended to be used in critical systems.',
        );
        createElem(overviewElem, 'hr');
        createElem(overviewElem, 'p', 'Select a game to play.');
        for (const [index, gameApi] of gameApis.entries()) {
          createElem(gameTypeList, 'button', gameApi.ui.name, {
            tip: gameApi.ui.description,
          }).onclick = () => {
            const managerUis = gameApi.createManagerUis();
            aiManager.release();
            gameTypeIndex = index;
            aiManager = managerUis.aiManager;
            close();
          };
        }
        return gameTypeList;
      },
      [{text: 'CANCEL', onClick: () => {}}],
    );
  };
};
