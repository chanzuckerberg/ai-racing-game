import {sleep} from '../utils/miscUtils';
import type {JsonObject} from '../utils/typeUtils';
import type {ExpandOneLevel} from '../utils/typeUtils';
import {
  assertArray,
  assertBoolean,
  assertJsonObject,
  assertParseFloat,
  assertRecord,
  assertString,
  notNullish,
  nullThrows,
} from '../utils/typeUtils';
import {
  createElem,
  createFileLoadButton,
  createPreWrapElem,
  formatDateTime,
  openDialog,
  openSaveDialog,
} from '../utils/uiUtils';
import {aiServiceModule} from '../aiService/implementations/frontendAiService';
import type {AiService, ModelInfo} from '../aiService/aiServiceApi';
import type {GameListener, GameManager} from '../gameManager/gameManagerApi';
import type {AiGameApi} from '../aiGame/aiGameApi';
import type {GetPart} from '../utils/miscUtils';
import type {GameParts} from '../gameEngine/gameEngineApi';

export class AiManager<Game extends GameParts<Game>> {
  private aiService: AiService<Game>;
  private trainButton: HTMLButtonElement;
  private trainStopButton: HTMLButtonElement;
  private trainIterationsField: HTMLInputElement;
  private trainHeatField: HTMLInputElement;
  private trainResetButton: HTMLButtonElement;
  private engineTypeButton: HTMLButtonElement;
  private testButton: HTMLButtonElement;
  private scenarioTableElem: HTMLElement;
  private playerTypeButton: HTMLButtonElement;
  private aiStatusElem: HTMLElement;
  private training: boolean = false;
  private scenarioList: {
    name: string;
    scenario: GetPart<Game, 'scenario'>;
    rowElem: HTMLElement;
    trainWith: HTMLInputElement;
    testWith: HTMLInputElement;
    fitnessElem: HTMLElement;
  }[] = [];
  private additionalModelIds: string[] = [];
  private modelTableElem: HTMLElement | null = null;
  private aiEngineType: string = aiServiceModule.aiEngines[0].name;
  private aiEngineConfig: JsonObject =
    aiServiceModule.aiEngines[0].defaultConfig;
  private defaultPlayerType: string;
  private trainingFitness: Record<string, number> | null = null;
  private testedFitness: Record<string, number> = {};

  constructor(
    private gameManager: GameManager<Game>,
    private aiGameModule: AiGameApi<Game>,
    private elems: {aiElem: HTMLElement},
  ) {
    this.defaultPlayerType = this.aiGameModule.aiPlayers[0].name;
    this.aiService = this.createAiService();
    this.gameManager.addGameListener(this.gameListener);

    this.elems.aiElem.innerHTML = '';
    this.elems.aiElem.classList.add('vert_bar');

    //////////////////////////////////////////////////////////////////////
    // Training UI: Execution
    //
    const trainControl = createElem(this.elems.aiElem, 'div', '', {
      cls: ['horiz_bar', 'baseline', 'compact'],
    });
    this.trainButton = createElem(trainControl, 'button', 'TRAIN', {
      tip: 'Start/continue training on the selected scenarios.',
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
      tip: 'A multiplier to the rate of training/exploration.',
    });
    this.trainHeatField.type = 'number';
    this.trainHeatField.value = '1';
    this.trainHeatField.style.width = '4em';
    createElem(trainControl, 'span', 'heat using');
    this.engineTypeButton = createElem(
      trainControl,
      'button',
      this.aiEngineType,
      {
        tip: 'Select the AI engine that controls the models and training.',
      },
    );
    this.engineTypeButton.onclick = this.openEngineTypeDialog.bind(this);

    //////////////////////////////////////////////////////////////////////
    // Training UI: Setup
    //
    const setupControl = createElem(this.elems.aiElem, 'div', '', {
      cls: ['horiz_bar'],
    });
    createFileLoadButton(
      setupControl,
      'LOAD SETUP',
      async (files) =>
        this.loadSetupFromJson(JSON.parse(await files[0].text())),
      {
        accept: '.mixsetup',
        tip: 'Load a file to restore the AI setup-- settings, scenarios, but NOT models.',
      },
    );
    const saveSetupButton = createElem(setupControl, 'button', 'SAVE SETUP');
    saveSetupButton.onclick = () =>
      openSaveDialog(
        JSON.stringify(this.saveSetupToJson()),
        `setup-${formatDateTime(new Date())}`,
        this.aiGameModule.getGameEngineModule().shortName + '.mixsetup',
      );
    saveSetupButton.title =
      'Save the current AI setup-- settings, scenarios, but NOT models.';
    const editConfigButton = createElem(setupControl, 'button', 'CONFIG', {
      tip: 'Edit the AI engine configuration.',
    });
    editConfigButton.onclick = this.editConfig.bind(this);
    this.trainResetButton = createElem(setupControl, 'button', 'RESTART', {
      tip:
        'End the current AI training session and start a new one.' +
        ' Clears all models. If you like one, save if first.',
    });
    this.trainResetButton.onclick = this.restartTraining.bind(this);

    createElem(this.elems.aiElem, 'div', '', {cls: ['hr']});

    //////////////////////////////////////////////////////////////////////
    // Training UI: Scenarios
    //
    const scenariosHeader = createElem(this.elems.aiElem, 'div', 'SCENARIOS:', {
      cls: ['horiz_bar', 'baseline'],
    });
    createFileLoadButton(
      scenariosHeader,
      'LOAD',
      async (files) => {
        for (const file of files) {
          const rawData = JSON.parse(await file.text());
          const data = assertRecord(rawData);
          if (data.scenarios || data.maps) {
            this.loadScenariosFromSetupJson(data);
          } else {
            const scenario = this.aiGameModule
              .getGameEngineModule()
              .createScenarioFromJson(data.scenario ?? data.gameMap);
            this.addScenarioEntry(scenario, file.name.replace(/\.mixmap$/, ''));
          }
        }
      },
      {
        accept: '.mixmap,.mixsetup',
        multiple: true,
        tip: 'Load one or more scenarios to train and test AI models.',
      },
    );
    createElem(scenariosHeader, 'button', 'ADD CURRENT', {}).onclick = () =>
      this.addScenarioEntry(
        this.aiGameModule
          .getGameEngineModule()
          .createScenarioCopy(this.gameManager.gameScenario),
        `copy-${formatDateTime(new Date())}`,
      );
    this.testButton = createElem(scenariosHeader, 'button', 'TEST', {
      tip:
        'Show the fitness of the models for the selected testing' +
        ' scenarios. This does not impact training.',
    });
    this.testButton.onclick = this.testFitness.bind(this);
    const scenarioListElem = createElem(this.elems.aiElem, 'div');
    const squishButton = createElem(scenariosHeader, 'button', '▾', {
      cls: ['square_button'],
      tip: 'Show/hide the list of scenarios.',
    });
    squishButton.onclick = () => {
      scenarioListElem.hidden = !scenarioListElem.hidden;
      squishButton.textContent = scenarioListElem.hidden ? '▸' : '▾';
    };
    this.scenarioTableElem = createElem(scenarioListElem, 'table');

    createElem(this.elems.aiElem, 'div', '', {cls: ['hr']});

    //////////////////////////////////////////////////////////////////////
    // Training UI: Models
    //
    const modelHeading = createElem(this.elems.aiElem, 'div', 'MODELS:', {
      cls: ['horiz_bar', 'baseline'],
    });
    createFileLoadButton(
      modelHeading,
      'LOAD',
      async (files) => {
        for (const file of files) {
          const data = JSON.parse(await file.text());
          const modelInfo = await this.aiService.loadModel(data.model ?? data);
          this.additionalModelIds = this.additionalModelIds.filter(
            (m) => m !== modelInfo.id,
          );
          this.additionalModelIds.push(modelInfo.id);
          this.renderStatus();
        }
      },
      {
        accept: '.mixai',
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
    this.renderStatus();
  }

  /**
   * Use the current AI service to train the models.
   *
   * @param iterations run this many iterations or until stopped
   * @param heat multiplier to the rate of training/exploration
   */
  async train(iterations: number = 20, heat: number = 1) {
    this.disableTrainButton();
    this.training = true;
    this.gameManager.stopGameLoop();
    const scenarioList = this.getScenariosForTraining();
    if (scenarioList.length === 0) {
      openDialog('Please select one or more valid scenarios.');
      this.enableTrainButton();
      return;
    }
    let iterationCounter = 0;
    while (this.training && iterationCounter < iterations) {
      try {
        // Let the UI update at least once per iteration. Other places
        // may do additional sleeps, but this is a minimum.
        await sleep(0);
        const startTime = performance.now();
        this.trainingFitness = await this.aiService.train(heat);
        if (this.trainingFitness == null) {
          this.trainingFitness = await this.aiService.calculateFitness(
            this.aiService.getBestModels().map(({id}) => id),
            scenarioList,
          );
        }
        const endTime = performance.now();
        iterationCounter += 1;
        this.renderStatus(endTime - startTime);
      } catch (e) {
        console.error('TRAINING ERROR:', e);
        openDialog(
          createPreWrapElem(
            'Error training model: ' +
              // @ts-expect-error Caught errors have unknown type.
              String(e?.message || pretty(e)) +
              '\n\nSee console for details.',
          ),
        );
        break;
      }
    }
    this.training = false;
    this.enableTrainButton();
  }

  stopTraining() {
    this.training = false;
  }

  release() {
    this.stopTraining();
    void this.aiService.release();
  }

  /**
   * Use the provided AI model to play the currently displayed scenario.
   */
  async playModel(modelInfo: ModelInfo) {
    try {
      const recording = await this.aiService.generateRecording(
        modelInfo.id,
        this.gameManager.gameScenario,
      );
      const playerType = modelInfo.metadata?.playerType;
      this.gameManager.playRecording(
        recording,
        this.gameManager.gameScenario,
        playerType === undefined ? undefined : String(playerType),
      );
    } catch (e) {
      console.error('PLAY ERROR:', e);
      // @ts-expect-error Caught errors have unknown type.
      openDialog('Error playing model: ' + String(e?.message || pretty(e)));
    }
  }

  setEngineType(engineType: string | undefined) {
    const aiEngine =
      engineType &&
      aiServiceModule.aiEngines.find((engine) => engine.name === engineType);
    if (!aiEngine) {
      throw new Error('Unknown AI engine type: ' + engineType);
    }
    this.aiEngineType = engineType;
    this.aiEngineConfig = aiEngine.defaultConfig;
    this.engineTypeButton.textContent = engineType;
  }

  /**
   * Set the player type. This is the adapter that defines how to use
   * an AI model to play the game. The one set here is used when
   * generating new models.
   */
  setPlayerType(playerType: string | undefined) {
    // Only set it if it's a known player type.
    if (!playerType || !this.aiGameModule.getAiPlayerModule(playerType)) {
      throw new Error('Unknown AI player type: ' + playerType);
    }
    this.defaultPlayerType = playerType;
    this.playerTypeButton.textContent = playerType;
  }

  /**
   * Add a scenario to the list that can be used for AI training and testing.
   */
  addScenarioEntry(scenario: GetPart<Game, 'scenario'>, name: string) {
    const rowElem = createElem(this.scenarioTableElem, 'tr');

    const trainWith = createElem(createElem(rowElem, 'td'), 'input', '', {
      tip: 'Train with this scenario.',
    });
    trainWith.type = 'checkbox';
    trainWith.onchange = () => {
      this.aiService.setTrainingScenarios(this.getScenariosForTraining());
    };

    const testWith = createElem(createElem(rowElem, 'td'), 'input', '', {
      tip: 'Test with this scenario.',
    });
    testWith.type = 'checkbox';
    testWith.checked = true;

    const fitnessElem = createElem(null, 'td', '', {cls: ['bg_none']});

    const scenarioEntry = {
      name,
      scenario,
      rowElem,
      trainWith,
      testWith,
      fitnessElem,
    };

    const showButton = createElem(createElem(rowElem, 'td'), 'button', 'VIEW', {
      cls: ['slim_button'],
    });
    showButton.onclick = () => {
      this.gameManager.loadGameScenario(scenarioEntry.scenario.toJson());
    };

    const nameTd = createElem(rowElem, 'td');
    const nameField = createElem(nameTd, 'input', '', {cls: ['slim_input']});
    nameField.value = name;
    nameField.onchange = () => (scenarioEntry.name = nameField.value);

    const removeTd = createElem(rowElem, 'td');
    createElem(removeTd, 'button', 'X', {
      cls: ['slim_button'],
    }).onclick = () => {
      this.scenarioList = this.scenarioList.filter(
        (entry) => entry !== scenarioEntry,
      );
      if (trainWith.checked) {
        this.aiService.setTrainingScenarios(this.getScenariosForTraining());
      }
      rowElem.remove();
    };

    rowElem.appendChild(fitnessElem);

    this.scenarioList.push(scenarioEntry);
    return scenarioEntry;
  }

  private getScenariosForTraining() {
    return this.scenarioList
      .filter(
        (scenarioEntry) =>
          scenarioEntry.trainWith.checked &&
          scenarioEntry.scenario.isPlayable(),
      )
      .map((scenarioEntry) => scenarioEntry.scenario);
  }

  private getScenariosForTest() {
    return this.scenarioList
      .filter((scenarioEntry) => scenarioEntry.testWith.checked)
      .map((scenarioEntry) => scenarioEntry.scenario);
  }

  private renderStatus(totalTime = 0) {
    this.aiStatusElem.innerHTML = '';
    const statusElem = createElem(this.aiStatusElem, 'div');
    const engineMetrics = this.aiService.getTrainingMetrics();
    for (const metric of this.aiService.getAiEngineInfo().engineMetricKeys) {
      createElem(
        statusElem,
        'div',
        `${metric.toUpperCase()}: ${engineMetrics[metric]?.string}`,
      );
    }
    createElem(statusElem, 'div', `TIME: ${Math.round(totalTime)}ms`);

    this.modelTableElem = createElem(statusElem, 'table');
    createElem(this.modelTableElem, 'tr', '', {cls: ['hr']});
    const headerRow = createElem(this.modelTableElem, 'tr');
    createElem(headerRow, 'th', '');
    // Each row will have multiple buttons in the "SAVE" column.
    // See `addModelRow` for details.
    createElem(headerRow, 'th', 'SAVE');
    createElem(headerRow, 'th', 'EDIT');
    createElem(headerRow, 'th', 'TRAIN', {
      tip: 'Fitness on training scenarios.',
    });
    createElem(headerRow, 'th', 'TEST', {tip: 'Fitness on testing scenarios.'});
    // Different implementations may have different metrics.
    // Add a column for each metric.
    for (const field of this.aiService.getAiEngineInfo().modelMetricKeys) {
      createElem(headerRow, 'th', field.toUpperCase());
    }
    createElem(headerRow, 'th', 'ID');
    createElem(this.modelTableElem, 'tr', '', {cls: ['hr']});
    // Add a row for each of the "best" models. For example, with a
    // genetic algorithm, these may be the best of each species.
    const bestModels = this.aiService.getBestModels();
    for (const model of bestModels) {
      this.addModelRow(model);
    }
    // Add rows for any additional models that were loaded but not
    // already listed above. If a model gets removed from the
    // population, the ID will no longer reference anything, so
    // filter those from the list.
    const bestModelIds = new Set(bestModels.map(({id}) => id));
    const additionalModels = this.additionalModelIds
      .filter((id) => !bestModelIds.has(id))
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
      tip: 'Show this AI model playing the current scenario.',
    }).onclick = async () => {
      await this.playModel(modelInfo);
    };

    createElem(playTd, 'button', 'FIT', {
      cls: ['slim_button'],
      tip: "Show this model's fitness for every individual scenario.",
    }).onclick = async () => {
      for (const scenarioEntry of this.scenarioList) {
        if (scenarioEntry.scenario.isPlayable()) {
          const fitnesses = await this.aiService.calculateFitness(
            [modelInfo.id],
            [scenarioEntry.scenario],
          );
          scenarioEntry.fitnessElem.textContent =
            fitnesses[modelInfo.id].toFixed(8);
        } else {
          scenarioEntry.fitnessElem.textContent = '';
        }
      }
    };

    const saveElem = createElem(createElem(row, 'td'), 'div', '', {
      cls: ['horiz_bar', 'compact'],
    });

    const saveRecButton = createElem(saveElem, 'button', 'REC', {
      cls: ['slim_button'],
      tip: 'Save a recording of this AI model playing the current scenario.',
    });
    saveRecButton.onclick = async () => {
      const recording = await this.aiService.generateRecording(
        modelInfo.id,
        this.gameManager.gameScenario,
      );
      const playerType = this.aiService.getModelPlayer(modelInfo.id)?.name;
      openSaveDialog(
        JSON.stringify({
          fileType: 'mixrec',
          version: 1,
          gameType: this.aiGameModule.getGameEngineModule().shortName,
          playerType,
          scenario: this.gameManager.gameScenario.toJson(),
          recording,
        }),
        `recording-${formatDateTime(new Date())}`,
        this.aiGameModule.getGameEngineModule().shortName + '.mixrec',
      );
    };

    const saveOriginalButton = createElem(saveElem, 'button', 'ORIG', {
      cls: ['slim_button'],
      tip: 'Save a file representing this AI model.',
    });
    saveOriginalButton.onclick = async () =>
      openSaveDialog(
        JSON.stringify({
          fileType: 'mixai',
          version: 1,
          gameType: this.aiGameModule.getGameEngineModule().shortName,
          aiEngine: this.aiService.getAiEngineInfo().shortName,
          model: await this.aiService.persistModel(modelInfo.id),
        }),
        `model-${formatDateTime(new Date())}`,
        this.aiGameModule.getGameEngineModule().shortName + '.mixai',
      );

    const saveCleanButton = createElem(saveElem, 'button', 'CLEAN', {
      cls: ['slim_button'],
      tip: 'Save a file representing this AI model but with extraneous nodes removed.',
    });
    saveCleanButton.onclick = async () => {
      openSaveDialog(
        JSON.stringify({
          fileType: 'mixai',
          version: 1,
          gameType: this.aiGameModule.getGameEngineModule().shortName,
          aiEngine: this.aiService.getAiEngineInfo().shortName,
          model: await this.aiService.persistModel(modelInfo.id, true),
        }),
        `model-${formatDateTime(new Date())}`,
        this.aiGameModule.getGameEngineModule().shortName + '.mixai',
      );
    };

    const editElem = createElem(createElem(row, 'td'), 'div', '', {
      cls: ['horiz_bar', 'compact'],
    });

    const editMetaButton = createElem(editElem, 'button', 'META', {
      cls: ['slim_button'],
      tip: 'Edit the metadata for this AI model.',
    });
    editMetaButton.onclick = this.editModelMetadata.bind(this, modelInfo);

    createElem(
      row,
      'td',
      `${this.trainingFitness?.[modelInfo.id]?.toFixed(4) ?? ''}`,
    );
    createElem(
      row,
      'td',
      `${this.testedFitness[modelInfo.id]?.toFixed(4) ?? ''}`,
    );

    for (const field of this.aiService.getAiEngineInfo().modelMetricKeys) {
      createElem(row, 'td', `${modelInfo.metrics[field].string}`);
    }

    createElem(row, 'td', modelInfo.id);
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

  private gameRewards: Record<string, number> = {};

  private gameListener: GameListener<Game> = {
    onStart: (gameInstanceId: string) => {
      this.gameRewards[gameInstanceId] = 0;
    },

    onStep: (
      gameInstanceId: string,
      _isInteractive: boolean,
      gameEnvironment: ExpandOneLevel<ReturnType<Game['environment']>>,
    ) => {
      const gameState = gameEnvironment.getState();
      const reward = this.aiGameModule.calculateRewardFromGameState(gameState);
      this.gameRewards[gameInstanceId] += reward;
    },

    onUiUpdate: (
      gameInstanceId: string,
      isInteractive: boolean,
      gameEnvironment: ExpandOneLevel<ReturnType<Game['environment']>>,
      action: ExpandOneLevel<ReturnType<Game['input']>>,
      playerType: string | undefined,
    ) => {
      const scenario = gameEnvironment.getScenario();
      const gameState = gameEnvironment.getLastValidState();
      const totalReward = this.gameRewards[gameInstanceId];

      // Look up the AI player type. Fall back to the default if not found.
      const aiPlayerModule =
        this.aiGameModule.getAiPlayerModule(playerType) ??
        nullThrows(this.aiGameModule.getAiPlayerModule(this.defaultPlayerType));
      const aiPlayer = aiPlayerModule.wrapEnvironment(
        this.aiGameModule.getGameEngineModule().createEnvironment(scenario),
      );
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
      // since it knows how to present the data it is passing to the AI model.
      tickDataElem.appendChild(aiPlayer.renderGameState(gameState));
      // Add the real-time fitness score and reward to the displayed data.
      const fitness =
        this.aiGameModule.calculateFitnessFromGameState(gameState);
      createElem(tickDataElem, 'pre', `fit: ${fitness.toFixed(8)}`);
      createElem(tickDataElem, 'pre', `reward: ${totalReward.toFixed(4)}`);
      return tickDataElem;
    },

    cleanUp: (gameInstanceId: string) => {
      delete this.gameRewards[gameInstanceId];
    },
  };

  private editConfig() {
    const dialogBody = createElem(null, 'div');
    const textArea = createElem(dialogBody, 'textarea');
    textArea.value = JSON.stringify(this.aiEngineConfig, null, 2);
    createElem(
      dialogBody,
      'div',
      'Changes will take effect after restarting the AI training session.',
    );
    openDialog(dialogBody, [
      {text: 'CANCEL', onClick: () => {}},
      {
        text: 'APPLY',
        onClick: () => {
          try {
            this.aiEngineConfig = JSON.parse(textArea.value);
            this.trainResetButton.classList.add('button_highlight');
          } catch (e) {
            openDialog(String(e));
          }
        },
      },
    ]);
  }

  private editModelMetadata(modelInfo: ModelInfo) {
    const dialogBody = createElem(null, 'div');
    const textArea = createElem(dialogBody, 'textarea');
    textArea.value = JSON.stringify(modelInfo.metadata, null, 2);
    openDialog(dialogBody, [
      {text: 'CANCEL', onClick: () => {}},
      {
        text: 'APPLY',
        onClick: async () => {
          try {
            await this.aiService.setModelMetadata(
              modelInfo.id,
              JSON.parse(textArea.value),
            );
            this.renderStatus();
          } catch (e) {
            openDialog(String(e));
          }
        },
      },
    ]);
  }

  private restartTraining() {
    this.stopTraining();
    void this.aiService.release();
    this.aiService = this.createAiService();
    this.aiService.setTrainingScenarios(this.getScenariosForTraining());
    this.additionalModelIds = [];
    this.renderStatus();
    this.trainResetButton.classList.remove('button_highlight');
  }

  private async testFitness() {
    this.testButton.disabled = true;
    this.testedFitness = await this.aiService.calculateFitness(
      [
        ...this.aiService.getBestModels().map(({id}) => id),
        ...this.additionalModelIds,
      ],
      this.getScenariosForTest(),
    );
    this.renderStatus();
    this.testButton.disabled = false;
  }

  /**
   * Load the AI setup (settings, scenarios, but NOT models) from a JSON
   * structure.
   */
  private loadSetupFromJson(jsonData: unknown) {
    this.stopTraining();
    const setup = assertRecord(jsonData);
    this.trainHeatField.value = String(assertParseFloat(setup.heat ?? 1));
    this.trainIterationsField.value = String(
      assertParseFloat(setup.iterations ?? 100),
    );
    if (setup.engineType) {
      this.setEngineType(assertString(setup.engineType));
    }
    this.aiEngineConfig = assertJsonObject(setup.config ?? {});
    this.setPlayerType(assertString(setup.playerType));
    this.scenarioList = [];
    this.scenarioTableElem.innerHTML = '';
    this.loadScenariosFromSetupJson(setup);
    this.trainResetButton.classList.add('button_highlight');
  }

  private loadScenariosFromSetupJson(recordData: Record<string, unknown>) {
    for (const rawScenarioData of assertArray(
      recordData.scenarios ?? recordData.maps,
    )) {
      const scenarioData = assertRecord(rawScenarioData);
      const scenarioEntry = this.addScenarioEntry(
        this.aiGameModule
          .getGameEngineModule()
          .createScenarioFromJson(
            scenarioData.scenario ?? scenarioData.gameMap,
          ),
        assertString(scenarioData.name),
      );
      scenarioEntry.trainWith.checked = assertBoolean(scenarioData.trainWith);
      scenarioEntry.testWith.checked = assertBoolean(scenarioData.testWith);
    }
    this.aiService.setTrainingScenarios(this.getScenariosForTraining());
  }

  /**
   * Save the current AI setup (settings, scenarios, but NOT models) to
   * a JSON structure.
   */
  private saveSetupToJson() {
    return {
      fileType: 'mixsetup',
      version: 1,
      gameType: this.aiGameModule.getGameEngineModule().shortName,
      iterations: this.getIterationsSetting(),
      heat: this.getHeatSetting(),
      engineType: this.aiEngineType,
      config: this.aiEngineConfig,
      playerType: this.defaultPlayerType,
      scenarios: this.scenarioList.map((scenarioEntry) => ({
        name: scenarioEntry.name,
        trainWith: scenarioEntry.trainWith.checked,
        testWith: scenarioEntry.testWith.checked,
        scenario: scenarioEntry.scenario.toJson(),
      })),
    };
  }

  private async openPlayerTypeDialog() {
    openDialog(
      (close) => {
        const playerTypeList = createElem(null, 'div', '', {
          cls: ['vert_bar', 'compact'],
        });
        for (const player of this.aiGameModule.aiPlayers) {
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
          'Changes will take effect after restarting the AI training session.',
        );
        return playerTypeList;
      },
      [{text: 'CANCEL', onClick: () => {}}],
    );
  }

  private async openEngineTypeDialog() {
    openDialog(
      (close) => {
        const engineTypeList = createElem(null, 'div', '', {
          cls: ['vert_bar', 'compact'],
        });
        for (const engine of aiServiceModule.aiEngines) {
          createElem(engineTypeList, 'button', engine.name, {
            tip: engine.description,
          }).onclick = () => {
            this.setEngineType(engine.name);
            this.trainResetButton.classList.add('button_highlight');
            close();
          };
        }
        createElem(
          engineTypeList,
          'div',
          'Changes will take effect after restarting the AI training session.',
        );
        return engineTypeList;
      },
      [{text: 'CANCEL', onClick: () => {}}],
    );
  }

  private createAiService() {
    return aiServiceModule.createAiService<Game>(
      this.aiGameModule,
      this.aiEngineType,
      this.aiEngineConfig,
      this.defaultPlayerType,
    );
  }
}
