import {GameManager} from './gameManager';
import {
  assertArray,
  assertBoolean,
  assertObject,
  assertParseFloat,
  assertRecord,
  assertString,
  JsonObject,
  notNullish,
  nullThrows,
  sleep,
} from '../utils/miscUtils';
import {
  createElem,
  createFileLoadButton,
  formatDateTime,
  openDialog,
  openSaveDialog,
} from '../utils/uiUtils';
import {GameMap} from '../game/gameMap';
import {GameTickOutcome, getLastSuccessfulOutcome} from '../game/gameEngine';
import {aiServiceModule} from '../aiService/implementations/frontendAiService';
import {AiService, ModelInfo} from '../aiService/aiServiceApi';

export class AiManager {
  private aiService: AiService;
  private trainButton: HTMLButtonElement;
  private trainStopButton: HTMLButtonElement;
  private trainIterationsField: HTMLInputElement;
  private trainHeatField: HTMLInputElement;
  private trainResetButton: HTMLButtonElement;
  private resetFitnessButton: HTMLButtonElement;
  private testButton: HTMLButtonElement;
  private aiMapTableElem: HTMLElement;
  private playerTypeButton: HTMLButtonElement;
  private aiStatusElem: HTMLElement;
  private training: boolean = false;
  private aiMapList: {
    name: string;
    gameMap: GameMap;
    rowElem: HTMLElement;
    trainWith: HTMLInputElement;
    testWith: HTMLInputElement;
    fitnessElem: HTMLElement;
  }[] = [];
  private additionalModelIds: string[] = [];
  private modelTableElem: HTMLElement | null = null;
  private aiEngineConfig: JsonObject = aiServiceModule.defaultConfig;
  private defaultPlayerType: string = aiServiceModule.aiPlayers[0].name;

  constructor(
    private gameManager: GameManager,
    private elems: {aiElem: HTMLElement; mapElem: HTMLElement},
  ) {
    this.aiService = this.createAiService();
    this.gameManager.renderGameStateFn = this.renderGameState.bind(this);

    this.elems.aiElem.classList.add('vert_bar');

    //////////////////////////////////////////////////////////////////////
    // Training UI: Execution
    //
    const trainControl = createElem(this.elems.aiElem, 'div', '', {
      cls: ['horiz_bar', 'baseline', 'compact'],
    });
    this.trainButton = createElem(trainControl, 'button', 'TRAIN', {
      tip: 'Start/continue training on the selected maps.',
    });
    this.trainButton.onclick = () =>
      this.train(this.getIterationsSetting(), this.getHeatSetting());
    this.trainStopButton = createElem(trainControl, 'button', 'STOP', {
      tip: 'Stop training. It can be resumed later.',
    });
    this.trainStopButton.onclick = () => this.stopTraining();
    this.trainStopButton.disabled = true;
    this.trainIterationsField = createElem(trainControl, 'input');
    this.trainIterationsField.type = 'number';
    this.trainIterationsField.value = '100';
    this.trainIterationsField.style.width = '4em';
    createElem(trainControl, 'span', 'times with');
    this.trainHeatField = createElem(trainControl, 'input', '', {
      tip: 'Heat above or below 1 adjusts the rate of change to models.',
    });
    this.trainHeatField.type = 'number';
    this.trainHeatField.value = '1';
    this.trainHeatField.style.width = '4em';
    createElem(trainControl, 'span', 'heat and');
    const editConfigButton = createElem(trainControl, 'button', 'CONFIG', {
      tip: 'Edit the AI engine configuration.',
    });
    editConfigButton.onclick = this.editConfig.bind(this);

    //////////////////////////////////////////////////////////////////////
    // Training UI: Setup
    //
    const setupControl = createElem(this.elems.aiElem, 'div', '', {
      cls: ['horiz_bar'],
    });
    this.trainResetButton = createElem(setupControl, 'button', 'RESET', {
      tip: 'Clear all models being trained. If you like one, save if first.',
    });
    this.trainResetButton.onclick = this.resetTraining.bind(this);
    this.resetFitnessButton = createElem(
      setupControl,
      'button',
      'RECALC FITNESS',
      {
        tip:
          'Recalculate the fitness and related data for all models. You' +
          ' usually want to do this after changing the training maps.',
      },
    );
    this.resetFitnessButton.onclick = this.resetFitness.bind(this);
    createFileLoadButton(
      setupControl,
      'LOAD SETUP',
      async (files) =>
        this.loadSetupFromJson(JSON.parse(await files[0].text())),
      {
        accept: '.driftsetup',
        tip: 'Load a file to restore the AI setup-- settings, maps, but NOT models.',
      },
    );
    const saveSetupButton = createElem(setupControl, 'button', 'SAVE SETUP');
    saveSetupButton.onclick = () =>
      openSaveDialog(
        JSON.stringify(this.saveSetupToJson()),
        `setup-${formatDateTime(new Date())}`,
        'driftsetup',
      );
    saveSetupButton.title =
      'Save the current AI setup-- settings, maps, but NOT models.';

    createElem(this.elems.aiElem, 'div', '', {cls: ['hr']});

    //////////////////////////////////////////////////////////////////////
    // Training UI: Maps
    //
    const mapsHeader = createElem(this.elems.aiElem, 'div', 'MAPS:', {
      cls: ['horiz_bar', 'baseline'],
    });
    createFileLoadButton(
      mapsHeader,
      'LOAD MAP',
      async (files) => {
        for (const file of files) {
          const rawData = JSON.parse(await file.text());
          const data = assertRecord(rawData);
          if (data.maps) {
            this.loadMapsFromSetupJson(data);
          } else {
            const gameMap = GameMap.fromJson(data.gameMap ?? data.map ?? data);
            this.addMapEntry(gameMap, file.name.replace(/\.driftmap$/, ''));
          }
        }
      },
      {
        accept: '.driftmap,.driftsetup',
        multiple: true,
        tip: 'Load one or more maps to train and test AI models.',
      },
    );
    createElem(mapsHeader, 'button', 'ADD CURRENT', {}).onclick = () =>
      this.addMapEntry(
        this.gameManager.gameMap.clone(),
        `copy-${formatDateTime(new Date())}`,
      );
    this.testButton = createElem(mapsHeader, 'button', 'TEST', {
      tip:
        'Show the fitness of the models for the selected testing' +
        ' maps. This does not impact training.',
    });
    this.testButton.onclick = this.testFitness.bind(this);
    const mapListElem = createElem(this.elems.aiElem, 'div');
    const squishButton = createElem(mapsHeader, 'button', '▾', {
      cls: ['square_button'],
      tip: 'Show/hide the list of maps.',
    });
    squishButton.onclick = () => {
      mapListElem.hidden = !mapListElem.hidden;
      squishButton.textContent = mapListElem.hidden ? '▸' : '▾';
    };
    this.aiMapTableElem = createElem(mapListElem, 'table');

    createElem(this.elems.aiElem, 'div', '', {cls: ['hr']});

    //////////////////////////////////////////////////////////////////////
    // Training UI: Models
    //
    const modelHeading = createElem(this.elems.aiElem, 'div', 'MODELS:', {
      cls: ['horiz_bar', 'baseline'],
    });
    createFileLoadButton(
      modelHeading,
      'LOAD MODEL',
      async (files) => {
        for (const file of files) {
          const data = JSON.parse(await file.text());
          const modelInfo = await this.aiService.loadModel(data.model ?? data);
          this.additionalModelIds.push(modelInfo.id);
          // Add the model row to the UI (or we could do a full a refresh).
          this.addModelRow(modelInfo);
        }
      },
      {
        accept: '.driftai',
        multiple: true,
        tip: 'Load one or more AI models to add to the list.',
      },
    );
    const playerControl = createElem(modelHeading, 'div', 'PLAYER:', {
      cls: ['horiz_bar', 'baseline'],
    });
    this.playerTypeButton = createElem(
      playerControl,
      'button',
      this.defaultPlayerType,
      {
        tip:
          'Select the AI player that controls how models are used to' +
          ' play the game. This only affects new models.',
      },
    );
    this.playerTypeButton.onclick = this.openPlayerTypeDialog.bind(this);
    this.aiStatusElem = createElem(this.elems.aiElem, 'div');
    // Render the initial status.
    this.renderStatus({});
  }

  /**
   * Use the current AI service to train the models.
   *
   * @param iterations run this many iterations or until stopped
   * @param heat heat above or below 1 adjust the rate of change to models
   */
  async train(iterations: number = 20, heat: number = 1) {
    this.disableTrainButton();
    this.training = true;
    this.gameManager.stopGameLoop();
    const mapList = this.getMapListForTraining().filter((gameMap) =>
      gameMap.getStartCell(),
    );
    if (mapList.length === 0) {
      openDialog(
        'Please select one or more maps (that have a valid starting position).',
      );
      this.enableTrainButton();
      return;
    }
    this.aiService.setMapList(mapList);
    // Recalculate the fitness scores for all models since they could
    // be, for example, test results instead of the training values.
    await this.aiService.calculateAllFitness();
    let iterationCounter = 0;
    while (this.training && iterationCounter < iterations) {
      try {
        // Let the UI update at least once per iteration. Other places
        // may do additional sleeps, but this is a minimum.
        await sleep(0);
        const {evaluationTimes, evolutionTime} = await this.aiService.train(
          heat,
        );
        iterationCounter += 1;
        // `evaluationTimes` normally has one value but can be used to
        // investigate performance of different model implementations.
        // It would be nice to support this in a less hacky way.
        this.renderStatus({
          totalTime: evaluationTimes[0] + evolutionTime,
          evaluationTimes,
          evolutionTime,
        });
      } catch (e) {
        console.error('EVOLUTION ERROR:', e);
        break;
      }
    }
    this.training = false;
    this.enableTrainButton();
  }

  stopTraining() {
    this.training = false;
  }

  /**
   * Use the provided AI model to play the currently displayed map.
   */
  async playModel(modelInfo: ModelInfo) {
    try {
      const recording = await this.aiService.generateRecording(
        modelInfo.id,
        this.gameManager.gameMap,
      );
      const playerType = modelInfo.metadata?.playerType;
      this.gameManager.playRecording(
        recording,
        this.gameManager.gameMap,
        playerType === undefined ? undefined : String(playerType),
      );
    } catch (e) {
      console.error('PLAY ERROR:', e);
      // @ts-expect-error Caught errors have unknown type.
      openDialog('Error playing model: ' + String(e?.message));
    }
  }

  /**
   * Set the player type. This is the adapter that defines how to use
   * an AI model to play the game. The one set here is used when
   * generating new models.
   */
  setPlayerType(playerType: string | undefined) {
    // Only set it if it's a known player type.
    if (playerType && aiServiceModule.getAiPlayerModule(playerType)) {
      this.defaultPlayerType = playerType;
      this.playerTypeButton.textContent = playerType;
    }
  }

  /**
   * Add a map to the list that can be used for AI training and testing.
   */
  addMapEntry(gameMap: GameMap, name: string) {
    const rowElem = createElem(this.aiMapTableElem, 'tr');

    const trainWith = createElem(createElem(rowElem, 'td'), 'input', '', {
      tip: 'Train with this map.',
    });
    trainWith.type = 'checkbox';

    const testWith = createElem(createElem(rowElem, 'td'), 'input', '', {
      tip: 'Test with this map.',
    });
    testWith.type = 'checkbox';
    testWith.checked = true;

    const fitnessElem = createElem(null, 'td', '', {cls: ['bg_none']});

    const mapEntry = {name, gameMap, rowElem, trainWith, testWith, fitnessElem};

    const showButton = createElem(createElem(rowElem, 'td'), 'button', 'VIEW', {
      cls: ['slim_button'],
    });
    showButton.onclick = () => {
      this.gameManager.loadGameMap(mapEntry.gameMap.toJson());
    };

    const nameTd = createElem(rowElem, 'td');
    const nameField = createElem(nameTd, 'input', '', {cls: ['slim_input']});
    nameField.value = name;
    nameField.onchange = () => (mapEntry.name = nameField.value);

    const removeTd = createElem(rowElem, 'td');
    createElem(removeTd, 'button', 'X', {
      cls: ['slim_button'],
    }).onclick = () => {
      this.aiMapList = this.aiMapList.filter((entry) => entry !== mapEntry);
      rowElem.remove();
    };

    rowElem.appendChild(fitnessElem);

    this.aiMapList.push(mapEntry);
    return mapEntry;
  }

  private getMapListForTraining() {
    return this.aiMapList
      .filter((mapEntry) => mapEntry.trainWith.checked)
      .map((mapEntry) => mapEntry.gameMap);
  }

  private getMapListForTest() {
    return this.aiMapList
      .filter((mapEntry) => mapEntry.testWith.checked)
      .map((mapEntry) => mapEntry.gameMap);
  }

  private renderStatus(info: {
    totalTime?: number;
    evaluationTimes?: number[];
    evolutionTime?: number;
  }) {
    // We normally only use one evaluation time, but the code is in
    // place to allow multiple values as a way to compare the speed
    // of different model implementations.
    const {totalTime = 0, evaluationTimes = [0, 0], evolutionTime = 0} = info;
    this.aiStatusElem.innerHTML = '';
    const statusElem = createElem(this.aiStatusElem, 'div');
    function timeToPercent(numerator: number) {
      return numerator === 0 ? 0 : Math.round((numerator / totalTime) * 100);
    }
    createElem(
      statusElem,
      'div',
      `ITERATION: ${this.aiService.getIteration()}`,
    );
    createElem(
      statusElem,
      'div',
      `TIME: ${Math.round(totalTime)}ms
       EVAL: ${timeToPercent(evaluationTimes[0])}%
       EVO: ${timeToPercent(evolutionTime)}%`,
      // The commented code below can be used when comparing the
      // speed of two different model implementations.
      //   EVAL1: ${Math.round(evaluationTimes[0])}ms
      //   EVAL2: ${Math.round(evaluationTimes[1])}ms
    );
    createElem(
      statusElem,
      'div',
      `MODELS: ${this.aiService.getPopulation().length}`,
    );
    // "Species" is a term used in genetic algorithms. Technically,
    // getBestModels() doesn't have to return species, but the UI
    // is more clear if we don't overly abstract the terminology.
    createElem(
      statusElem,
      'div',
      `SPECIES: ${this.aiService.getBestModels().length}`,
    );

    this.modelTableElem = createElem(statusElem, 'table');
    createElem(this.modelTableElem, 'tr', '', {cls: ['hr']});
    const headerRow = createElem(this.modelTableElem, 'tr');
    createElem(headerRow, 'th', '');
    // Each row will have multiple buttons in the "SAVE" column.
    // See `addModelRow` for details.
    createElem(headerRow, 'th', 'SAVE');
    // Different implementations may have different metrics.
    // Add a column for each metric.
    for (const field of aiServiceModule.modelMetricKeys) {
      createElem(headerRow, 'th', field.toUpperCase());
    }
    createElem(this.modelTableElem, 'tr', '', {cls: ['hr']});
    // Add a row for each of the "best" models. For example, with a
    // genetic algorithm, these may be the best of each species.
    for (const model of this.aiService.getBestModels()) {
      this.addModelRow(model);
    }
    // Add a rows for any additional models that were loaded. If a
    // model gets removed from the population, the ID will no longer
    // reference anything, so filter those from the list.
    const additionalModels = this.additionalModelIds
      .map((id) => this.aiService.getModelInfo(id))
      .filter(notNullish);
    for (const model of additionalModels) {
      this.addModelRow(model);
    }
  }

  private addModelRow(modelInfo: ModelInfo) {
    const row = createElem(this.modelTableElem, 'tr');
    const playTd = createElem(row, 'td', '', {cls: ['horiz_bar', 'compact']});
    createElem(playTd, 'button', 'PLAY', {
      cls: ['slim_button'],
      tip: 'Show this AI model playing the current map.',
    }).onclick = async () => {
      await this.playModel(modelInfo);
    };

    createElem(playTd, 'button', 'FIT', {
      cls: ['slim_button'],
      tip: 'Show the fitness for every individual test and training map.',
    }).onclick = async () => {
      for (const mapEntry of this.aiMapList) {
        if (
          (mapEntry.testWith.checked || mapEntry.trainWith.checked) &&
          mapEntry.gameMap.getStartCell()
        ) {
          const fitness = await this.aiService.calculateFitness(
            modelInfo.id,
            mapEntry.gameMap,
          );
          mapEntry.fitnessElem.textContent = fitness.toFixed(8);
        } else {
          mapEntry.fitnessElem.textContent = '';
        }
      }
    };

    const saveElem = createElem(createElem(row, 'td'), 'div', '', {
      cls: ['horiz_bar', 'compact'],
    });

    const saveRecButton = createElem(saveElem, 'button', 'REC', {
      cls: ['slim_button'],
      tip: 'Save a recording of this AI model playing the current map.',
    });
    saveRecButton.onclick = async () => {
      const recording = await this.aiService.generateRecording(
        modelInfo.id,
        this.gameManager.gameMap,
      );
      const playerType = this.aiService.getModelPlayer(modelInfo.id)?.name;
      openSaveDialog(
        JSON.stringify({
          filetype: 'driftrec',
          version: 1,
          playerType,
          gameMap: this.gameManager.gameMap.toJson(),
          recording,
        }),
        `recording-${formatDateTime(new Date())}`,
        'driftrec',
      );
    };

    const saveOriginalButton = createElem(saveElem, 'button', 'ORIG', {
      cls: ['slim_button'],
      tip: 'Save a file representing this AI model.',
    });
    saveOriginalButton.onclick = async () =>
      openSaveDialog(
        JSON.stringify({
          filetype: 'driftai',
          version: 1,
          model: await this.aiService.persistModel(modelInfo.id),
        }),
        `model-${formatDateTime(new Date())}`,
        'driftai',
      );

    const saveCleanButton = createElem(saveElem, 'button', 'CLEAN', {
      cls: ['slim_button'],
      tip: 'Save a file representing this AI model but with extraneous nodes removed.',
    });
    saveCleanButton.onclick = async () => {
      openSaveDialog(
        JSON.stringify({
          filetype: 'driftai',
          version: 1,
          model: await this.aiService.persistModel(modelInfo.id, true),
        }),
        `model-${formatDateTime(new Date())}`,
        'driftai',
      );
    };

    for (const field of aiServiceModule.modelMetricKeys) {
      createElem(row, 'td', `${modelInfo.metrics[field].string}`);
    }
  }

  private disableTrainButton() {
    this.trainButton.disabled = true;
    this.trainStopButton.disabled = false;
  }

  private enableTrainButton() {
    this.trainButton.disabled = false;
    this.trainStopButton.disabled = true;
  }

  private getHeatSetting() {
    return parseFloat(this.trainHeatField.value);
  }

  private getIterationsSetting() {
    return parseInt(this.trainIterationsField.value);
  }

  /**
   * Render a view of the current game state that shows what is sent
   * to the AI along with other related data.
   *
   * @param tickOutcome outcome of the last game tick
   * @param gameMap the map being played
   * @param playerType the AI player type
   * @returns the rendered HTML element
   */
  private renderGameState(
    tickOutcome: GameTickOutcome,
    gameMap: GameMap,
    playerType: string | undefined,
  ) {
    // Look up the AI player type. Fall back to the default if not found.
    const aiPlayerModule =
      aiServiceModule.getAiPlayerModule(playerType) ??
      nullThrows(aiServiceModule.getAiPlayerModule(this.defaultPlayerType));
    const aiPlayer = aiPlayerModule.createAiPlayer();
    // If the AI player type was found, the display name is just its
    // name. Otherwise, add the fallback player type in parentheses.
    const playerDisplayName =
      aiPlayerModule.name === playerType
        ? playerType
        : `${playerType ?? 'unknown'} (${aiPlayerModule.name})`;

    const tickDataElem = createElem(null, 'div', '', {
      cls: ['vert_bar'],
    });
    createElem(tickDataElem, 'div', `PLAYER: ${playerDisplayName}`);
    // The AI player is responsible for rendering most of the game state
    // since it know how to present that data it is passing to the AI model.
    tickDataElem.appendChild(aiPlayer.renderGameState(tickOutcome, gameMap));
    // Add the real-time fitness score to the displayed data.
    const lastSuccessfulOutcome = getLastSuccessfulOutcome(tickOutcome);
    const fitness = this.aiService.calculateFitnessFromGameState(
      lastSuccessfulOutcome,
    );
    createElem(tickDataElem, 'pre', `fit: ${fitness.toFixed(8)}`);
    return tickDataElem;
  }

  private editConfig() {
    const dialogBody = createElem(null, 'div');
    const textArea = createElem(dialogBody, 'textarea');
    textArea.value = JSON.stringify(this.aiEngineConfig, null, 2);
    createElem(dialogBody, 'div', 'Changes will take effect after next reset.');
    openDialog(dialogBody, [
      {text: 'CANCEL', onClick: () => {}},
      {
        text: 'APPLY',
        onClick: () => {
          try {
            this.aiEngineConfig = JSON.parse(textArea.value);
            this.trainResetButton.classList.add('button_highlight');
          } catch {
            openDialog('Invalid JSON');
          }
        },
      },
    ]);
  }

  private resetTraining() {
    this.stopTraining();
    this.aiService = this.createAiService();
    this.additionalModelIds = [];
    this.renderStatus({});
    this.trainResetButton.classList.remove('button_highlight');
  }

  /**
   * Reset the fitness scores for all models, including any related
   * data like how long a model has been stuck at the same fitness.
   */
  private async resetFitness() {
    this.resetFitnessButton.disabled = true;
    this.stopTraining();
    this.aiService.setMapList(this.getMapListForTraining());
    await this.aiService.resetAllFitnessData();
    await this.aiService.calculateAllFitness();
    this.renderStatus({});
    this.resetFitnessButton.disabled = false;
  }

  /**
   * Temporarily update the fitness scores for all models to be based
   * on the selected testing maps rather than the training maps. This
   * does not impact training.
   */
  private async testFitness() {
    this.testButton.disabled = true;
    this.stopTraining();
    // Set the map list to the ones selected for testing and update
    // the fitness scores for all models. The map list and fitness
    // will be restored to the ones for training as needed, not here.
    this.aiService.setMapList(
      this.getMapListForTest().filter((gameMap) => gameMap.getStartCell()),
    );
    await this.aiService.calculateAllFitness();
    this.renderStatus({});
    this.testButton.disabled = false;
  }

  /**
   * Load the AI setup (settings, maps, but NOT models) from a JSON
   * structure.
   */
  private loadSetupFromJson(jsonData: unknown) {
    this.stopTraining();
    const setup = assertRecord(jsonData);
    this.trainHeatField.value = String(assertParseFloat(setup.heat ?? 1));
    this.trainIterationsField.value = String(
      assertParseFloat(setup.iterations ?? 100),
    );
    this.aiEngineConfig = assertObject(setup.config ?? {});
    this.setPlayerType(assertString(setup.playerType));
    this.aiMapList = [];
    this.aiMapTableElem.innerHTML = '';
    this.loadMapsFromSetupJson(setup);
    this.trainResetButton.classList.add('button_highlight');
  }

  private loadMapsFromSetupJson(recordData: Record<string, unknown>) {
    for (const rawMapData of assertArray(recordData.maps)) {
      const mapData = assertRecord(rawMapData);
      const mapEntry = this.addMapEntry(
        GameMap.fromJson(mapData.gameMap ?? mapData.map),
        assertString(mapData.name),
      );
      mapEntry.trainWith.checked = assertBoolean(mapData.trainWith);
      mapEntry.testWith.checked = assertBoolean(mapData.testWith);
    }
  }

  /**
   * Save the current AI setup (settings, maps, but NOT models) to
   * a JSON structure.
   */
  private saveSetupToJson() {
    return {
      filetype: 'driftsetup',
      version: 1,
      iterations: this.getIterationsSetting(),
      heat: this.getHeatSetting(),
      config: this.aiEngineConfig,
      playerType: this.defaultPlayerType,
      maps: this.aiMapList.map((mapEntry) => ({
        name: mapEntry.name,
        trainWith: mapEntry.trainWith.checked,
        testWith: mapEntry.testWith.checked,
        gameMap: mapEntry.gameMap.toJson(),
      })),
    };
  }

  private async openPlayerTypeDialog() {
    openDialog(
      (close) => {
        const playerTypeList = createElem(null, 'div', '', {
          cls: ['vert_bar', 'compact'],
        });
        for (const player of aiServiceModule.aiPlayers) {
          createElem(playerTypeList, 'button', player.name, {
            tip: player.description,
          }).onclick = () => {
            this.setPlayerType(player.name);
            this.trainResetButton.classList.add('button_highlight');
            close();
          };
        }
        createElem(
          playerTypeList,
          'div',
          'Changes will take effect after next reset.',
        );
        return playerTypeList;
      },
      [{text: 'CANCEL', onClick: () => {}}],
    );
  }

  private createAiService() {
    const aiService = aiServiceModule.createAiService(
      this.aiEngineConfig,
      this.defaultPlayerType,
    );
    return aiService;
  }
}
