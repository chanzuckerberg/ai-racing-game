# MixMatch AI System

### Overview

- DriftRacer is a simple against-the-clock racing game.
  - It can be played by a person or an AI.
  - If a person is playing, the game runs at a fixed 60 frames per second.
  - The API for AI simply takes the AI's "keyboard" inputs, runs one game frame, and immediately returns the updated game state, which can be passed back through the AI to produce the keyboard inputs for the next frame.
- Challenge yourself to develop/train the best AI!
- The game is an in-browser javascript app.
  - Being familiar with javascript/typescript helps.
- Two AI systems are provided, which also run in the browser.
  - You can modify those systems or do something totally different. You can also train AI models without writing any code at all.
  - AI expertise is not required, but it can help.

### Development Setup

- A dev env is provided that uses npm, typescript, esbuild, eslint and vscode.
  - Build out/app.html (the entire app is one file) with npm run build or from vscode.
  - Vscode opens the page automatically, or you can open app.html from your file manager or the web browser's file menu. Just entering the local URL into the browser might not work.
- The provided code uses no web server, but you could in theory integrate one if it helps develop your AI.
  - This could be useful if you want to leverage existing AI tools that don't run in the browser.
  - The AiService class is designed with that in mind.
  - The game engine should be runnable in most any javascript environment.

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

### The Game Itself

- `GameManager`: The user interface that manages the game.
  - Loading/displaying the current game scenario, playing a recording, and allowing a human to play, etc.
  - Does not know anything about AI, though features like recordings are used by the AI integration.
- `GameEngine`: A module with everything needed for gameplay.
  - Environment: The system for running the game– transitioning from one game state to another based on player inputs and game logic (e.g. physics). The game runs as a series of time steps.
  - Scenario: A level, map or starting state for the game.
  - State: Represents a moment in time of the game environment (e.g. player position, velocity, etc).
  - Input: The currently pressed buttons or other inputs from the player.
- Two games are included.
  - DriftRacer: A simple racing game where you race on a track defined as a grid of squares (each of which can be drivable space, a barrier, a finish or the starting position).
  - CartPole: A very simple pole-balancing game traditionally used to demo AI training. This is a good minimalist game for debugging AI issues.

### AI-Game Integration

- `AiManager`: The user interface that manages AI training and related features.
- `AiService`: The main API for controlling AI training and related features.
  - Even though the provided AiService implementation runs entirely in the browser, the API is designed so that the core AI features (models, training, etc) could be run on a separate machine and efficiently interacted with via network calls.
- `AiGame`: Exposes the game in a way that's suitable for training AI models.
  - AiPlayer: A wrapper for a game environment that helps AI play the game.
    - Given game inputs (e.g. from an AI model), passes those inputs (perhaps with modifications) to the game environment and returns a digested form of the game state.
    - Depending on the AiPayer, the amount it does could vary greatly. It could give the AI model very little assistance, or it could in theory go so far as to just ignore the AI model and completely play the game itself.
    - Can also render a view of the digested game state for displaying a debug UI.
  - AiEnvironment: Implements an interface needed for AI models and training.
    - Determines the AiPlayer to use based on metadata associated with the AI model.
    - Provides other things needed by AI training such as the calculated reward.

### General-Purpose AI

The two AI systems listed below are provided by default. Each one includes an AiModel class and an AiTrainer class. The AI systems and APIs are generic. They just interact with an environment through a defined interface. They don't know they're playing games.

- `Genetic AI`: A basic neural network and genetic algorithm implemented from scratch.
  - Works pretty well and trains surprisingly fast given that it's implemented 100% in javascript.
  - Tends to hit an upper limit in model training that falls short of human-level performance.
- `Reinforcement AI`: A reinforcement learning implementation that uses TensorFlow.js.
  - TensorFlow.js is an advanced AI library that can run entirely in the browser.
  - In theory, reinforcement learning could produce better results that a genetic algorithm, but in practice, something is broken with my implementation. I doesn't seem to learn much and then collapses, even for a very simple game like CartPole.

You could ignore these in-browser AI solutions and implement your own AiService to interact with whatever ML system you like.
