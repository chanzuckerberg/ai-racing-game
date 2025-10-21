# MixMatch AI: A Modular System for Learning and Experimentation

## Table of Contents

- [Project Status](#project-status)
- [Code of Conduct](#code-of-conduct)
- [Getting Started](#getting-started)
  - [Overview](#overview)
  - [Development Setup](#development-setup)
  - [Example Setup Steps for MacOS](#example-setup-steps-for-macos)
- [Architecure](#architecure)
  - [The Game Interface](#the-game-interface)
  - [AI-Game Integration](#ai-game-integration)
  - [General-Purpose AI](#general-purpose-ai)
- [Using the App](#using-the-app)
  - [General Notes and Tips](#general-notes-and-tips)
  - [Notes and Tips for Genetic AI](#notes-and-tips-for-genetic-ai)
  - [Game UI (DriftRacer)](#game-ui-driftracer)
  - [AI Training UI (Genetic AI)](#ai-training-ui-genetic-ai)
- [Reporting Security Issues](#reporting-security-issues)

## Project Status

This project is unmaintained. Issues and pull requests may or may not get a response. It is made available for others to download, fork, learn from and experiment with. It is not intended for use in production systems.

## Code of Conduct

This project adheres to the Contributor Covenant [code of conduct](https://github.com/chanzuckerberg/.github/blob/master/CODE_OF_CONDUCT.md). By participating, you are expected to uphold this code. Please report unacceptable behavior to [opensource@chanzuckerberg.com](mailto:opensource@chanzuckerberg.com).

## Getting Started

### Overview

- MixMatch AI is a system that lets you explore training AI to play games.
- It includes some games and AI engines, and more can be added by implementing the provided APIs.
- The provided games, AI engines, and everything connecting them together runs locally in a web browser.
- The included games are ...
  - DriftRacer: A simple against-the-clock racing game where you race on tracks defined as grids of squares.
  - CartPole: A very simple pole-balancing game traditionally used to demo AI training. This is a good minimalist game for debugging AI issues.
- The games can be played by a person or an AI.
  - If a person is playing, the game runs at a fixed speed.
  - The AI plays via an API that takes the AI's "keyboard" inputs, runs one game frame, and immediately returns the updated game state, which can be passed back through the AI to produce the inputs for the next frame.
- Two AI engines are provided, though one of them is not working well.
  - You can use those engines as-is without writing any code, or you can modify them, or even write/integrate your own AI engine.
  - AI expertise is not required, but it can help.
  - For more information, see the [General-Purpose AI](#general-purpose-ai) section below. You can also take a look at the code, which includes a lot of comments.

### Development Setup

- A dev environment is provided that uses npm, typescript, esbuild, eslint and vscode.
  - Build out/app.html (the entire app is one file) with `npm run build` or from vscode.
  - Vscode opens the page automatically, or you can open app.html from your file manager or the web browser's file menu. Just entering the local URL into the browser might not work due to browser security restrictions.
- The provided code uses no web server, but the AiService interface is designed to make it possible to integrate one.
  - This could be useful if you want to leverage existing AI tools that don't run in the browser.
  - The provided games should work in most any javascript environment, so it's possible to run them in a fast loop with AI on a server.

### Example Setup Steps for MacOS

General system setup ...

```
# Install nodenv to manage NodeJS versions.
brew install nodenv

# Install a recent version of NodeJS.
nodenv install 20.15.0
```

Project setup ...

```
# Install npm packages.
npm install
```

Project build and run (or use vscode) ...

```
# (optional) Run typescript checks.
npm run types

# (optional) Run lint checks.
npm run lint

# Build the app.
npm run build

# Load the app in your default browser.
open out/app.html
```

<br>

## Architecure

<img src="docs/diagram.svg" width="1000" alt="architecture diagram">

### The Game Interface

- `GameManager`: The user interface that manages the game.
  - Loading/displaying the current game scenario, playing a recording, and allowing a human to play, etc.
  - Does not know anything about AI, though features like recordings are used by the AI integration.
- `GameEngine`: A set of APIs for implementing a given game.
  - Environment: The system for running the game– transitioning from one game state to another based on player inputs and game logic (e.g. physics). The game runs as a series of time steps.
  - Scenario: A level, map or starting state for the game.
  - State: Represents a moment in time of the game environment (e.g. player position, velocity, etc).
  - Input: The currently pressed buttons or other inputs from the player.

### AI-Game Integration

- `AiManager`: The user interface that manages AI training and related features.
- `AiService`: The main API for controlling AI training and related features.
  - Even though the provided AiService implementation runs entirely in the browser, the API is designed so that the core AI features (models, training, etc) could be run on a separate machine and efficiently interacted with via network calls.
- `AiGame`: APIs for exposing the game in a way that's suitable for training AI models.
  - AiPlayer: A wrapper for a game environment that helps AI play the game.
    - Given game inputs (e.g. from an AI model), passes those inputs (perhaps with modifications) to the game environment and returns a digested form of the game state.
    - Depending on the AiPayer, the amount it does could vary greatly. It could give the AI model very little assistance, or it could in theory go so far as to just ignore the AI model and completely play the game itself.
    - Can also render a view of the digested game state for displaying a debug UI.
  - AiEnvironment: Provides an interface needed for AI models and training.
    - Determines the AiPlayer to use based on metadata associated with the AI model.
    - Provides other things needed by AI training such as the calculated reward.

### General-Purpose AI

The two AI engines listed below are included. Each one has an AiModel class and an AiTrainer class. The AI engines and APIs are generic. They just interact with an environment through a defined interface. They don't know they're playing games.

- `Genetic AI`: A basic neural network and genetic algorithm implemented from scratch.
  - Works pretty well and trains surprisingly fast given that it's implemented 100% in javascript.
  - Tends to hit an upper limit in model training that may fall short of the performance of a skilled human.
- `Reinforcement AI`: A reinforcement learning implementation that uses TensorFlow.js.
  - TensorFlow.js is an advanced AI library that can run entirely in the browser.
  - In theory, reinforcement learning could produce better results that a genetic algorithm, but in practice, something is broken with the included implementation. I doesn't seem to learn much and then collapses, even for a very simple game like CartPole.

You could ignore these in-browser AI solutions (and the associated API definitions) and instead implement your own AiService to interact with whatever ML system you like.

## Using the App

### General Notes and Tips

- If you want to do a lot of training, don't run the app through vscode. Even if you run without debugging, performance may be greatly reduced vs opening out/app.html from command line.
- You generally need to keep the browser window in the foreground when running training. Otherwise it may pause or run very slowly.
- If training is running, some actions (like changing settings) won't work until you stop it. Other actions like playing the game, editing scenarios, or caluclating fitness on test scenarios may work but could hit performance issues.
- Some configuration changes (e.g. the AI engine config) require a full engine restart, which loses all models, so you'll need to save and reload any you want to keep. The RESTART button turns orange when you've made a change that may require a restart.
- The AI Player is important. For DriftRacer, "directed_flip_cull_fsb-2-1-0_f4" works well.
- Sample model and game map files are available under /samples.

### Notes and Tips for Genetic AI

- Fitness is an measure of how well a model performs for a given scenario as a whole. Each iteration, the AI engine chooses the most fit models in each species, keeps them for the next iteration, and creates/mutates child models.
  - In contrast, reinforcement learning uses reward, which is similar to fitness but is calculated for every step in the environment (and possibly summed).
  - Also, reinforcement learning does not create new models. It just updates the models in place.
- Stagnation (STAG) is how long it's been since a model or its ancestors had an improvement in fitness. If a species' stagnation is too high (as defined by its best model) it gets removed.
  - When ranking models by fitness, model age and stagnation are tie-breakers, so the newest model wins.
- While the heat value can be less than 1, if you're using the default config you'll generally want to set it above 1.
  - If your heat is too low, you may see that the best models are not much more that one iteration old (even though the stagnation continuous to rise), because the child models are not significantly different from the parent.
  - If your heat is too high, you'll likely see that the best models get very old, because the changes when creating child models are too big and too noisy.

### Game UI (DriftRacer)

The UI is divided into left and right sections. The left half (shown here) is for the game itself and playback of recordings.

<img src="docs/game-screen.png" width="400" alt="game interface"><br>

1. Select the game type (DriftRacer or CartPole).
2. Load or save the current map. Play the game yourself. The game is played with the arrow keys.
3. Dashboard of the current game being played.
4. A finish block. There can be more than one. To edit, just click blocks to switch between wall, open space, and finish blocks.
5. The player.
6. The start position. Can be set with shift-click.
7. Controls for playing back recordings of an AI playing the game: load a recording, play/pause, rewind, and speed of playback.
8. The keys currently pressed in the game being played.
9. The AiPlayer debug info. See the code for details.

### AI Training UI (Genetic AI)

The right half of the UI (shown here) is for managing the AI and training.

<img src="docs/ai-screen.png" width="400" alt="AI training interface"><br>

1. Start/continue training using the specified AI engine. Training stops after the given number of iterations or when STOP is clicked. Heat is a multiplier to the rate of training/exploration.
2. Load/save the entire AI setup (settings, maps, but not the actual models).
3. Edit the internal AiEngine config. A reset is needed for this to take effect.
4. Remove all models and restart the training.
5. Add a scenario (a.k.a. map) to the list for AI training/testing. You can load from file or add a copy of the current map from the left.
6. Calculate the fitness of all models on the test maps (second checkbox in the table). It will then show up in the models table below.
7. Map list for AI training/testing.
   - First checkbox to use map for training and second checkbox for testing.
   - View a copy of this map on the left. Unsaved edits on the left will be lost!
8. Load a model to add to the population being trained.
   - If training continues, it will survive or not by the same rules as the rest.
   - Is always visible at the end of the list for as long as it survives.
9. The AiPlayer to use when creating new models (not child models).
   - The "directed" AiPlayer has configurations reflected in the name. See code for details.
10. Summary of the latest training iteration.
11. The list of models (every model for Reinforcement, best per species for Genetic).
    - PLAY: Show this AI model playing the map currently loaded in the game area on the left.
    - FIT: Show the current fitness for this AI model next to each map in the map list.
    - REC: Save a recording of this AI model playing the current map.
    - ORIG/CLEAN: Save a file representing this AI model (optionally with extraneous nodes removed).
    - META: Edit the metadata for this model. The AI engine may use metadata to control some features.
    - TRAIN/TEST: The last fitness score against the training maps and test maps.
    - Metrics (see AiEngine code for details) … SPEC: species ID, POP: species population, SIZE: model size, AGE: model age, STAG: model stagnation.

## Reporting Security Issues

The code in this repository is not for use in production systems. It is just for exploration and learning. That said, if you believe you have found a security issue, please responsibly disclose by contacting us at [security@chanzuckerberg.com](mailto:security@chanzuckerberg.com).
