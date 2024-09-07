### Overview

- DriftRacer is a simple against-the-clock racing game.
  - It can be played by a person or an AI.
  - If a person is playing, the game runs at a fixed 60 frames per second.
  - The API for AI simply takes the AI's "keyboard" inputs, runs one game frame, and immediately returns the updated game state, which can be passed back through the AI to produce the keyboard inputs for the next frame.
- Challenge yourself to develop/train the best AI!
- The game is an in-browser javascript app.
  - Being familiar with javascript/typescript helps.
- A working AI is provided, which is also javascript running in the browser.
  - You can use/modify that simple AI or do something totally different.
  - AI expertise is not required, but can certainly give an edge.

### Development Setup

- This project uses npm, typescript, esbuild, eslint and vscode.
  - Build out/app.html (the entire app is one file) with npm run build or from vscode.
  - Vscode opens the page automatically, or you can open app.html from your file manager or the web browser's file menu. Just entering the local URL into the browser might not work.
- The provided code uses no web server, but you can integrate one if it helps in developing your AI.
  - The AiService class is designed with that in mind.
  - The game engine should be runnable in most any javascript env.
  - This may be useful if you want to leverage existing AI tools that don't run in the browser.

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

# Architecure

### The Racing Game

- `GameManager`: The user interface that controls non-AI elements such as loading/displaying the current game map, playing a recording, and allowing a human to play.
- `GameMap`: A race track defined as a grid of squares each of which can be drivable space, a barrier, a finish or the start.
- `GameEngine`: The core game logic that takes a map and maintains game state based on user inputs.
  - The game runs as a series of "ticks" (like ticks of a clock).
  - Each tick represents 1/60 of a second (though AI is not constrained to playing in real time).
  - For each tick, the game takes the pressed buttons as input, runs calculations (e.g. physics), and returns the updated game state.

### AI-Game Integration

- `AiManager`: The user interface that controls AI training and related features.
- `AiService`: The main API for controlling AI training and related features.
  - Even though the provided AiService implementation runs entirely in the browser, the API is designed so that the core AI features (models, training, etc) could be run on a separate machine and efficiently interacted with via network calls.
- `AiPlayer`: An adapter between the GameEngine and ML model.
  - Takes a game state (and an ML model) as input. Returns the buttons to press for the next tick of the game.
  - Generally works by digesting key information from the game state to pass as an array of numbers to the ML model, and then interpreting the ML output array as the buttons to press. However, the implementation could be anything. It could even ignore the ML model and just have hard-coded logic to play the game.
  - Can also return a view of the digested game state for rendering to a debug UI.

### General-Purpose AI

If you have an ML setup you like, you could ignore this and implement your own AiService (and possibly AiPlayer) to interact with your ML system.

- `AiModel`: An ML model that can take an input array and give an output array.
  - The provided implementation (BespokeAiModel) is a basic sigmoid-based neural network that can run in the browser.
- `AiEngine`: An AI trainer that iteratively improves the models.
  - The provided implementation (BespokeAiEngine) uses a genetic algorithm, and the AiEngine API to some degree reflects that, but other techniques could be implemented with little or no change to the API.
