import type { ComponentProps } from "svelte";
import type { SlashCommandOptions, SlashMenuItem } from "./types";
import { autoUpdate, type VirtualElement } from "@floating-ui/dom";
import { m } from "@reintersect/copy/messages";
import { ZERO_CONTEXT_KEY } from "@reintersect/zero-svelte";
import { Extension, type Range } from "@tiptap/core";
import Suggestion, { exitSuggestion } from "@tiptap/suggestion";
import { Array } from "effect";
import Fuse from "fuse.js";
import { useSuggestionState } from "#svelte/editor/editorExtensions/index.ts";
import {
  consumeSuggestionKeydown,
  getSuggestionAppendTarget,
  updateFloatingPosition,
} from "#svelte/editor/suggestions/floatingPosition.ts";
import { getExternalReferenceAdapter } from "#svelte/nodes/externalReference/index.ts";
import { pollSlashItem } from "#svelte/nodes/poll/slashItem.ts";
import { canInsertTable } from "#svelte/nodes/table/limits.ts";
import { tableSlashItem } from "#svelte/nodes/table/slashItem.ts";
import { SvelteRenderer } from "#svelte/SvelteRenderer.svelte.ts";
import { blocks } from "./blocks";
import {
  getIntegrationCommandHost,
  getIntegrationInsertTarget,
  getIntegrationSlashAdapter,
  integrationCommandItems,
  integrationSearchFor,
  integrationSlashItems,
  withExactCommandFirst,
} from "./integration";
import { SLASH_MENU_FRAME_WIDTH_PROPERTY, slashMenuAnchor, slashMenuFrameWidth } from "./menuFrame";
import { referenceSearchFor, referenceSlashCommands } from "./referenceCommands";
import SlashSuggestion from "./SlashSuggestion.svelte";
import { slashMenuSegments } from "./segments";

export const SLASH_COMMAND_PRIORITY = 101;

export const SlashCommandExtension = Extension.create<SlashCommandOptions>({
  name: "SlashCommand", // i18n-ignore: extension name
  priority: SLASH_COMMAND_PRIORITY,

  addOptions() {
    return {
      items: blocks,
      menuLabel: m.editor_slash_block_commands_label(),
      dismissWhenEmpty: false,
      contexts: new Map(),
      excludedNodes: [],
    };
  },

  addProseMirrorPlugins() {
    const { menuLabel, dismissWhenEmpty, contexts, excludedNodes } = this.options;
    const adapter = getExternalReferenceAdapter(contexts);
    const integrations = getIntegrationSlashAdapter(contexts);
    const isSearchQuery = (query: string) =>
      referenceSearchFor(query) !== undefined ||
      integrationSearchFor(integrations, query) !== undefined;
    const availableItems = () => {
      const availability = { adapter, zero: contexts.has(ZERO_CONTEXT_KEY) };

      return [
        ...this.options.items,
        ...(this.editor.schema.nodes.poll ? [pollSlashItem] : []),
        ...(canInsertTable(this.editor.state) ? [tableSlashItem] : []),
        ...referenceSlashCommands
          .filter((command) => command.available(availability))
          .map(({ item }) => item),
        ...integrationCommandItems(getIntegrationCommandHost(contexts)),
        ...integrationSlashItems({
          adapter: integrations,
          editor: this.editor,
          target: getIntegrationInsertTarget(contexts),
        }),
      ].filter(({ available }) => available?.() !== false);
    };

    return [
      Suggestion({
        char: "/",
        allowSpaces: true,
        allow: ({ state }) =>
          !(
            state.selection.$from.parent.type.spec.code ||
            Array.contains(excludedNodes, state.selection.$from.parent.type.name) ||
            state.selection.$from.marks().some((mark) => mark.type.name === "code")
          ),
        command: ({ editor, props, range }) => {
          props.command({ editor, range });
        },
        editor: this.editor,
        items: ({ query }) => {
          const available = availableItems();

          return query.trim() === ""
            ? available
            : withExactCommandFirst(
                new Fuse(available, {
                  includeScore: true,
                  keys: ["title", { name: "alias", weight: 2 }],
                })
                  .search(query)
                  .sort(({ score: scoreA }, { score: scoreB }) => (scoreA ?? 0) - (scoreB ?? 0))
                  .map(({ item }) => item),
                query,
              );
        },
        shouldShow: ({ editor }) => editor.isFocused,
        render: () => {
          const { editor } = this;
          const suggestionState = useSuggestionState();
          const suggestionId = `${editor.commands.getEditorId()}-slashmenu`;
          let renderer: SvelteRenderer<
            typeof SlashSuggestion,
            ComponentProps<typeof SlashSuggestion>
          > | null = null;
          let container: HTMLElement | null = null;
          let cleanupAutoUpdate: (() => void) | null = null;
          let currentClientRect: (() => DOMRect | null) | null = null;
          let currentItems: SlashMenuItem[] = [];
          let currentRange: Range = { from: 0, to: 0 };
          const reference: VirtualElement = {
            contextElement: editor.view.dom,
            getBoundingClientRect: () =>
              slashMenuAnchor({ dom: editor.view.dom, caret: currentClientRect?.() ?? null }),
          };

          const place = (element: HTMLElement) => {
            element.style.setProperty(
              SLASH_MENU_FRAME_WIDTH_PROPERTY,
              slashMenuFrameWidth(editor.view.dom),
            );
            updateFloatingPosition(reference, element);
          };

          const dismissSuggestion = () => {
            if (container) {
              container.style.display = "none";
            }
            suggestionState.setIsOpen(suggestionId, false);
            exitSuggestion(editor.view);
          };

          const syncItems = (items: SlashMenuItem[]) => {
            currentItems = items;
            renderer?.updateProps({ items });
          };

          const syncRange = (range: Range) => {
            currentRange = range;
            renderer?.updateProps({ range });
          };

          return {
            onStart: (props) => {
              container = document.createElement("div");
              container.style.position = "fixed";
              container.style.width = "max-content";
              getSuggestionAppendTarget(editor).appendChild(container);

              renderer = new SvelteRenderer(SlashSuggestion, {
                element: container,
                context: contexts,
                props: {
                  editor,
                  items: currentItems,
                  range: currentRange,
                  menuLabel,
                  query: props.query,
                  segments: slashMenuSegments(availableItems()),
                  onNoResultsSelect: dismissSuggestion,
                },
              });

              syncItems(props.items);
              syncRange(props.range);
              suggestionState.attachSuggestion(suggestionId, true);

              if (
                !isSearchQuery(props.query) &&
                props.items.length === 0 &&
                (dismissWhenEmpty || props.query.includes(" "))
              ) {
                dismissSuggestion();
                return;
              }

              if (!props.clientRect) {
                return;
              }

              currentClientRect = props.clientRect;
              cleanupAutoUpdate = autoUpdate(reference, container, () => {
                if (container) {
                  place(container);
                }
              });
              place(container);
            },

            onKeyDown(props) {
              return consumeSuggestionKeydown(
                props,
                renderer?.component.onKeyDown?.(props) ?? false,
              );
            },

            onUpdate(props) {
              if (!props.clientRect) {
                return;
              }

              if (
                !isSearchQuery(props.query) &&
                props.items.length === 0 &&
                (dismissWhenEmpty || props.query.includes(" "))
              ) {
                dismissSuggestion();
                return;
              }

              syncItems(props.items);
              syncRange(props.range);
              renderer?.updateProps({
                query: props.query,
                segments: slashMenuSegments(availableItems()),
              });
              suggestionState.setIsOpen(suggestionId, true);

              currentClientRect = props.clientRect;
              if (container) {
                container.style.display = "";
                place(container);
              }
            },

            onExit() {
              cleanupAutoUpdate?.();
              renderer?.destroy();
              container?.remove();
              suggestionState.detachSuggestion(suggestionId);
            },
          };
        },
      }),
    ];
  },
});
