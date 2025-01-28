import {isInList, recordFromKeys} from './miscUtils';

export type ButtonStates<Button extends string> = {[K in Button]?: boolean};

export class UserInput<Button extends string> {
  private initialButtonStates: ButtonStates<Button>;
  private buttonStates: ButtonStates<Button>;
  private lastButtonStates: ButtonStates<Button>;
  private buttonChanges: {
    [K in Button]?: boolean;
  } = {};
  private keydownListener: (event: KeyboardEvent) => void;
  private keyupListener: (event: KeyboardEvent) => void;

  constructor(
    private buttons: readonly Button[],
    initialButtonStates?: ButtonStates<Button>,
  ) {
    this.initialButtonStates =
      initialButtonStates ?? recordFromKeys(buttons, () => false);
    this.buttonStates = {...initialButtonStates};
    this.lastButtonStates = {...initialButtonStates};
    this.keydownListener = this.handleKeydown.bind(this);
    this.keyupListener = this.handleKeyup.bind(this);
  }

  startListening() {
    this.stopListening();
    this.buttonStates = {...this.initialButtonStates};
    this.lastButtonStates = {...this.initialButtonStates};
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
    return !!(buttonChange != null ? buttonChange : this.buttonStates[button]);
  }

  getButtonsForFrame() {
    return recordFromKeys(this.buttons, (b) => this.isButtonActiveForFrame(b));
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
    if (isInList(button, this.buttons)) {
      this.buttonStates[button] = value;
      if (value !== this.lastButtonStates[button]) {
        this.buttonChanges[button] = value;
      }
      return true;
    }
    return false;
  }
}
