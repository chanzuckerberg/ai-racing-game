import {nullThrows} from './typeUtils';

export function createElem<K extends keyof HTMLElementTagNameMap>(
  parent: HTMLElement | null,
  tag: K,
  text: string = '',
  options?: {cls?: string[]; tip?: string},
): HTMLElementTagNameMap[K] {
  const child = document.createElement(tag);
  child.textContent = text;
  child.classList.add(...(options?.cls ?? []).filter((c) => c));
  child.title = options?.tip ?? '';
  if (parent) {
    parent.appendChild(child);
  }
  return child;
}

export function createPreWrapElem(
  text: string,
  parent: HTMLElement | null = null,
) {
  return createElem(parent, 'div', text, {cls: ['pre_wrap']});
}

export function openDialog(
  content: Node | string | ((close: () => void) => Node | string),
  buttonCallbacks?:
    | (() => void)
    | {text: string; focus?: boolean; onClick: () => void}[],
) {
  const buttons = Array.isArray(buttonCallbacks)
    ? buttonCallbacks
    : [{text: 'OK', focus: true, onClick: buttonCallbacks ?? (() => {})}];
  const modalElem = nullThrows(document.getElementById('modal'));
  const close = () => {
    modalElem.classList.remove('modal_open');
  };
  modalElem.innerHTML = '';
  modalElem.classList.add('modal_open');
  const constraintElem = createElem(modalElem, 'div', '', {
    cls: ['modal_constraint'],
  });
  const dialogElem = createElem(constraintElem, 'div', '', {cls: ['dialog']});
  const contentElem = createElem(dialogElem, 'div', '', {
    cls: ['dialog_content'],
  });
  const buttonsElem = createElem(dialogElem, 'div', '', {
    cls: ['dialog_buttons'],
  });
  for (const {text, onClick, focus} of buttons) {
    const button = createElem(buttonsElem, 'button', text);
    button.onclick = () => {
      close();
      onClick();
    };
    if (focus) {
      button.focus();
    }
  }
  const contentValue = typeof content === 'function' ? content(close) : content;
  const contentNode =
    typeof contentValue === 'string'
      ? document.createTextNode(contentValue)
      : contentValue;
  contentElem.appendChild(contentNode);
}

export function openSaveDialog(
  content: string,
  defaultFilename: string,
  extension: string,
) {
  const dialogBody = createElem(null, 'div');
  const filenameInput = createElem(dialogBody, 'input', '');
  createElem(dialogBody, 'span', `.${extension}`);
  filenameInput.type = 'text';
  filenameInput.value = defaultFilename;
  filenameInput.style.width = '16rem';
  setTimeout(() => {
    filenameInput.focus();
    filenameInput.select();
  }, 0);
  const save = () => {
    const blob = new Blob([content], {type: 'text/plain'});
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filenameInput.value}.${extension}`;
    a.click();
    URL.revokeObjectURL(url);
  };
  openDialog(dialogBody, [
    {text: 'CANCEL', onClick: () => {}},
    {text: 'SAVE', onClick: save},
  ]);
}

export function createFileLoadButton(
  parent: HTMLElement | null,
  text: string,
  onFileLoad: (files: File[]) => void,
  options?: {accept?: string; multiple?: boolean; cls?: string[]; tip?: string},
) {
  const labelElem = createElem(parent, 'label', '', {
    cls: ['contents'],
  });
  const inputElem = createElem(labelElem, 'input', '');
  const buttonElem = createElem(labelElem, 'button', text, {
    cls: options?.cls,
    tip: options?.tip,
  });
  // TODO: If we're going to explicitly trigger file load like this,
  // we probably don't need the wrapping label, though it would be
  // great if it could work implicitly without this onclick logic.
  buttonElem.onclick = () => {
    inputElem.click();
  };
  inputElem.style.display = 'none';
  inputElem.type = 'file';
  inputElem.accept = options?.accept ?? '';
  inputElem.multiple = options?.multiple ?? false;
  inputElem.onchange = () => {
    if (inputElem.files?.length) {
      onFileLoad([...inputElem.files]);
    }
    inputElem.value = '';
  };
}

export function formatDateTime(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${year}-${month}-${day}-${hours}${minutes}`;
}
