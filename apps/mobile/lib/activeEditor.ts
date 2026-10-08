import type { EnrichedTextInputInstance } from "react-native-enriched-html";

export const activeEnrichedEditor: { current: EnrichedTextInputInstance | null } = {
  current: null,
};

export const blurActiveEnrichedEditor = () => {
  const editor = activeEnrichedEditor.current;
  if (!editor) return;
  try {
    editor.blur();
  } catch {
    activeEnrichedEditor.current = null;
  }
};
