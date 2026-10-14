export type InputModality = "keyboard" | "pointer";

const FINE_POINTER = "(pointer: fine)";

export const shouldAutofocusComposer = () => window.matchMedia(FINE_POINTER).matches;

export const activationModality = (event: MouseEvent | KeyboardEvent): InputModality =>
  event.type.startsWith("key") || event.detail === 0 ? "keyboard" : "pointer";
