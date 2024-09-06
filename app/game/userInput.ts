import {recordFromKeys} from '../utils/miscUtils';
import {BUTTONS, Button, ButtonStates} from './gameEngine';

const INITIAL_BUTTON_STATES = Object.fromEntries(
  BUTTONS.map((button) => [button, false]),
) as ButtonStates;

export class UserInput {
  private buttonStates = {...INITIAL_BUTTON_STATES};
  private lastButtonStates = {...INITIAL_BUTTON_STATES};
  private buttonChanges: {
    [K in Button]?: boolean;
  } = {};
  private keydownListener: (event: KeyboardEvent) => void;
  private keyupListener: (event: KeyboardEvent) => void;

  constructor() {
    this.keydownListener = this.handleKeydown.bind(this);
    this.keyupListener = this.handleKeyup.bind(this);
  }

  startListening() {
    this.stopListening();
    this.buttonStates = {...INITIAL_BUTTON_STATES};
    this.lastButtonStates = {...INITIAL_BUTTON_STATES};
    this.buttonChanges = {};
    document.body.addEventListener('keydown', this.keydownListener);
    document.body.addEventListener('keyup', this.keyupListener);
  }

  stopListening() {
    document.body.removeEventListener('keydown', this.keydownListener);
    document.body.removeEventListener('keyup', this.keyupListener);
  }

  startNewFrame() {
    this.lastButtonStates = {...this.buttonStates};
    this.buttonChanges = {};
  }

  isButtonActiveForFrame(button: Button) {
    const buttonChange = this.buttonChanges[button];
    return buttonChange != null ? buttonChange : this.buttonStates[button];
  }

  getButtonsForFrame() {
    return recordFromKeys(BUTTONS, (b) => this.isButtonActiveForFrame(b));
  }

  private handleKeydown = (event: KeyboardEvent) => {
    if (this.updateButton(event.key, true)) {
      event.preventDefault();
    }
  };

  private handleKeyup = (event: KeyboardEvent) => {
    if (this.updateButton(event.key, false)) {
      event.preventDefault();
    }
  };

  private updateButton(button: string, value: boolean): boolean {
    switch (button) {
      case 'ArrowLeft':
      case 'ArrowRight':
      case 'ArrowUp':
      case 'ArrowDown':
        this.buttonStates[button] = value;
        if (value !== this.lastButtonStates[button]) {
          this.buttonChanges[button] = value;
        }
        return true;
    }
    return false;
  }
}
