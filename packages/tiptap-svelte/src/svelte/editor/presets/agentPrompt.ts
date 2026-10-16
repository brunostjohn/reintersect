import type { Extensions } from "@tiptap/core";
import type { Contexts } from "#lib/svelte/index.ts";
import type { SlashMenuItem } from "#svelte/editor/suggestions/slashMenu/index.ts";
import type { PlaceholderOption } from "#svelte/editor/types.ts";
import { m } from "@reintersect/copy/messages";
import { agentShiftEnter, EditorIdExtension, PasteCleanup } from "@reintersect/tiptap/isomorphic";
import Placeholder from "@tiptap/extension-placeholder";
import { appReferenceClaimsOf } from "#svelte/editor/editorExtensions/appReferenceClaims.ts";
import {
  collapseSelectionOnEscape,
  PasteMentionLinks,
  sendBehavior,
} from "#svelte/editor/editorExtensions/index.ts";
import { PasteCallClip } from "#svelte/editor/editorExtensions/pasteCallClip.ts";
import { PasteExternalReferenceLinks } from "#svelte/editor/editorExtensions/pasteExternalReferenceLinks.ts";
import { SlashCommandExtension } from "#svelte/editor/suggestions/slashMenu/index.ts";
import { CustomEmoji } from "#svelte/nodes/customEmoji/index.ts";
import {
  ExternalReference,
  getExternalReferenceAdapter,
} from "#svelte/nodes/externalReference/index.ts";
import { EditorMention } from "#svelte/nodes/mention/editorExtension.ts";
import { getMentionAdapter } from "#svelte/nodes/mention/index.ts";
import { agentPromptStarterKit } from "#svelte/readOnlyPresets/starterKits.ts";
import { sharedEmoji } from "./sharedExtensions";

export interface AgentPromptPresetConfig {
  placeholder?: PlaceholderOption;
  editorId?: string;
  onSend?: () => void;
  onModSend?: () => boolean;
  onEmptyEscape?: () => boolean;
  slashCommands?: SlashMenuItem[];
  contexts: Contexts;
}

export const getAgentPromptPreset = (config: AgentPromptPresetConfig): Extensions => {
  const {
    placeholder = m.common_forms_ask_anything_placeholder(),
    editorId = "",
    onSend,
    onModSend,
    onEmptyEscape,
    slashCommands = [],
    contexts,
  } = config;

  return [
    EditorIdExtension.configure({
      editorId,
    }),
    Placeholder.configure({
      placeholder: () => (typeof placeholder === "function" ? placeholder() : placeholder),
    }),
    agentPromptStarterKit(),
    EditorMention.configure({ contexts }),
    ExternalReference.configure({ contexts }),
    PasteCallClip.configure({ adapter: getExternalReferenceAdapter(contexts) }),
    PasteExternalReferenceLinks.configure({
      adapter: getExternalReferenceAdapter(contexts),
      appReferences: appReferenceClaimsOf(contexts),
    }),
    PasteMentionLinks.configure({ resolveLink: getMentionAdapter(contexts)?.resolveLink }),
    sharedEmoji(),
    CustomEmoji.configure({ contexts }),
    ...(slashCommands.length > 0 || getExternalReferenceAdapter(contexts)?.searchQueryOptions
      ? [
          SlashCommandExtension.configure({
            contexts,
            items: slashCommands,
            menuLabel: m.editor_slash_conversation_commands_label(),
            dismissWhenEmpty: true,
          }),
        ]
      : []),
    PasteCleanup,
    collapseSelectionOnEscape.configure({ onEmptyEscape }),
    sendBehavior.configure({ contexts, surface: "agentPrompt", onSend, onModSend }),
    agentShiftEnter,
  ];
};
