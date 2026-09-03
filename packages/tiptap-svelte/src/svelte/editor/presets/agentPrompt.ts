import type { Extensions } from "@tiptap/core";
import type { Contexts } from "#lib/svelte/index.ts";
import { agentShiftEnter, EditorIdExtension, PasteCleanup } from "@reintersect/tiptap/isomorphic";
import Placeholder from "@tiptap/extension-placeholder";
import {
  collapseSelectionOnEscape,
  PasteMentionLinks,
  sendBehavior,
} from "#svelte/editor/editorExtensions/index.ts";
import { getMentionAdapter, Mention } from "#svelte/nodes/mention/index.ts";
import { agentPromptStarterKit, sharedEmoji } from "./sharedExtensions";

export interface AgentPromptPresetConfig {
  placeholder?: string;
  editorId?: string;
  onSend?: () => void;
  contexts: Contexts;
}

export const getAgentPromptPreset = (config: AgentPromptPresetConfig): Extensions => {
  const { placeholder = "Ask anything", editorId = "", onSend, contexts } = config;

  return [
    EditorIdExtension.configure({
      editorId,
    }),
    Placeholder.configure({
      placeholder: () => placeholder,
    }),
    agentPromptStarterKit(),
    Mention.configure({ contexts }),
    PasteMentionLinks.configure({ resolveLink: getMentionAdapter(contexts)?.resolveLink }),
    sharedEmoji(),
    PasteCleanup,
    collapseSelectionOnEscape,
    agentShiftEnter,
    sendBehavior.configure({ contexts, surface: "agentPrompt", onSend }),
  ];
};
