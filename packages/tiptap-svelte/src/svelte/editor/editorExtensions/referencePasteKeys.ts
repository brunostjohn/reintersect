const MODIFIER_KEYS: ReadonlySet<string> = new Set([
  "Alt",
  "AltGraph",
  "CapsLock",
  "Control",
  "Fn",
  "FnLock",
  "Hyper",
  "Meta",
  "NumLock",
  "ScrollLock",
  "Shift",
  "Super",
  "Symbol",
  "SymbolLock",
]);

const COMPOSING_KEYS: ReadonlySet<string> = new Set(["Dead", "Process", "Unidentified"]);

const ERASING_KEYS: ReadonlySet<string> = new Set(["Backspace", "Delete"]);

const typesText = ({ altKey, ctrlKey, isComposing, key, metaKey }: KeyboardEvent) =>
  isComposing || COMPOSING_KEYS.has(key) || (key.length === 1 && !metaKey && (!ctrlKey || altKey));

const editsPastedText = ({ ctrlKey, key, metaKey }: KeyboardEvent) =>
  ERASING_KEYS.has(key) || ((ctrlKey || metaKey) && key.toLowerCase() === "z");

export const referencePasteKeyIntent = (event: KeyboardEvent) => {
  if (MODIFIER_KEYS.has(event.key) || typesText(event)) return "wait";

  return editsPastedText(event) ? "keep" : "leave";
};
