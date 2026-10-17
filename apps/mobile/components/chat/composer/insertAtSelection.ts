import type { EnrichedTextInputInstance } from "react-native-enriched-html";
import type { EnrichedSelection } from "@/hooks/editor/useEnrichedComposer";

const INSERT_CARRIER_URL = "about:blank";

export interface InsertAtSelectionOptions {
  readonly editor: EnrichedTextInputInstance | null;
  readonly selection: EnrichedSelection;
  readonly text: string;
}

export const insertAtSelection = ({ editor, selection, text }: InsertAtSelectionOptions) => {
  if (editor === null) return;

  editor.setLink(selection.start, selection.end, text, INSERT_CARRIER_URL);
  editor.removeLink(selection.start, selection.start + text.length);
};
