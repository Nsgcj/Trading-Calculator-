// Accept a single decimal number, optionally grouped like an en-US chart quote.
// Do not guess at ambiguous comma decimals or pull a number out of pasted prose.
export function parseClipboardNumber(text) {
  if (typeof text !== 'string') return null;
  const value = text.trim().replaceAll('−', '-').replace(/^([+-]?)\$/u, '$1');
  if (!/^[+-]?(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?$/iu.test(value)) return null;
  const clean = value.replaceAll(',', '').replace(/^\+/u, '');
  if (!Number.isFinite(Number(clean))) return null;
  return clean.replace(/^(-?)\./u, '$10.');
}

export function setNumericCopyValue(element, value, {until=null}={}) {
  if(Number.isFinite(until)) element.dataset.copyUntil=String(until); else delete element.dataset.copyUntil;
  const clean = parseClipboardNumber(value === null || value === undefined ? '' : String(value));
  if (clean === null) delete element.dataset.copyValue;
  else element.dataset.copyValue = clean;
}

let nextInputId = 0;
export function enhanceNumericInputs(root) {
  const doc = root.ownerDocument ?? root;
  for (const input of root.querySelectorAll('input[data-number-paste]')) {
    if (input.parentElement?.classList.contains('numeric-input-row')) continue;
    if (!input.id) {
      do { input.id = `numeric-paste-${++nextInputId}`; } while (doc.getElementById(input.id) && doc.getElementById(input.id) !== input);
    }
    const button = doc.createElement('button');
    button.type = 'button';
    button.className = 'numeric-action numeric-paste';
    button.dataset.numberPasteTarget = input.id;
    button.textContent = 'Paste';
    const caption = input.labels?.[0] ?? input.parentElement?.querySelector('label:not([for])');
    if (caption && !caption.contains(input) && !caption.htmlFor) caption.htmlFor = input.id;
    const label = input.dataset.numberPaste || caption?.textContent.trim() || 'number';
    button.setAttribute('aria-label', 'Paste ' + label);
    const row = doc.createElement('div');
    row.className = 'numeric-input-row';
    input.before(row);
    row.append(input, button);
  }
}

const installed = new WeakSet();

export function installNumericClipboard(root = document) {
  if (installed.has(root)) return;
  installed.add(root);
  const doc = root.ownerDocument ?? root;
  const win = doc.defaultView;
  const buttons = [...root.querySelectorAll('button[data-number-copy]')];
  function outputFor(button) { return doc.getElementById(button.dataset.numberCopy); }
  function syncCopyButtons() {
    for (const button of buttons) {
      if (button.hasAttribute('data-number-copy-managed')) continue;
      button.hidden = !outputFor(button)?.dataset.copyValue;
    }
  }
  syncCopyButtons();
  if (buttons.length) new win.MutationObserver(syncCopyButtons).observe(root, {
    attributes: true, attributeFilter: ['data-copy-value'], subtree: true,
  });

  const toast = doc.createElement('div');
  toast.setAttribute('role', 'status');
  toast.className = 'numeric-clipboard-status';
  (root.body ?? root).append(toast);
  let timer;
  function say(message) {
    toast.textContent = message;
    clearTimeout(timer);
    timer = setTimeout(() => { toast.textContent = ''; }, 3500);
  }

  enhanceNumericInputs(root);

  root.addEventListener('click', async event => {
    const button = event.target.closest?.('button[data-number-copy], button[data-number-paste-target]');
    if (!button || button.disabled) return;
    if (button.dataset.numberCopy !== undefined) {
      const output = outputFor(button);
      if(output?.dataset.copyUntil && Date.now()>=Number(output.dataset.copyUntil)){say('Verification expired. Confirm the current inputs before copying.');return;}
      const value = parseClipboardNumber(output?.dataset.copyValue ?? output?.textContent ?? '');
      if (value === null) return;
      try {
        await win.navigator.clipboard.writeText(value);
        say('Copied ' + value);
      } catch {
        // Select the rendered number so ordinary keyboard or touch copy still works.
        const range = doc.createRange();
        range.selectNodeContents(output);
        const selection = win.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
        say('Clipboard access unavailable. Copy the selected number.');
      }
      return;
    }
    const input = doc.getElementById(button.dataset.numberPasteTarget);
    if (!input || input.disabled || input.readOnly) return;
    try {
      const value = parseClipboardNumber(await win.navigator.clipboard.readText());
      if (value === null) {
        say('Copy one number, then try Paste again.');
        return;
      }
      // Validate in a detached clone so invalid text cannot clear the current value.
      const check = input.cloneNode();
      check.value = value;
      if (check.value === '' || !check.validity.valid) {
        say('That number is outside this field’s allowed values.');
        return;
      }
      input.value = check.value;
      input.dispatchEvent(new win.Event('input', { bubbles: true }));
      say('Pasted ' + value);
    } catch {
      input.focus({ preventScroll: true });
      say('Clipboard access unavailable. Use your keyboard or touch menu to paste.');
    }
  });
}

if (typeof document !== 'undefined') installNumericClipboard();
