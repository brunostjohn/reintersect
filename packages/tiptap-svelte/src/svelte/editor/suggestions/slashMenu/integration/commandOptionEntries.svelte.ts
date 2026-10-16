import type { IntegrationReferenceStatus } from "@reintersect/effect/schema/externalReferences";
import type { MentionSuggestionItem } from "@reintersect/tiptap/isomorphic";
import type {
  IntegrationCommandApp,
  IntegrationCommandChoice,
  IntegrationCommandOption,
  IntegrationCommandValue,
  IntegrationSlashAdapter,
} from "./types.ts";
import { m } from "@reintersect/copy/messages";
import { Array, Match } from "effect";
import { untrack } from "svelte";
import { useOptionalMentionAdapter } from "#svelte/nodes/mention/searchContext.ts";
import { MentionSuggestionState } from "#svelte/nodes/mention/suggestionState.svelte.ts";
import { useIntegrationSlashAdapter } from "./adapter.ts";
import { useIntegrationSearch } from "./useIntegrationSearch.svelte.ts";

export type CommandOptionStatus = "text" | "loading" | "failed" | "ready";

export interface CommandOptionEntry {
  readonly key: string;
  readonly label: string;
  readonly value: IntegrationCommandValue;
  readonly detail?: string;
  readonly mention?: MentionSuggestionItem;
  readonly status?: IntegrationReferenceStatus;
}

export interface CommandOptionEntries {
  readonly status: CommandOptionStatus;
  readonly entries: ReadonlyArray<CommandOptionEntry>;
}

interface CommandOptionEntriesOptions {
  readonly app: () => IntegrationCommandApp;
  readonly option: () => IntegrationCommandOption | undefined;
  readonly query: () => string;
}

const matches = (choice: IntegrationCommandChoice, query: string) => {
  const term = query.trim().toLocaleLowerCase();

  return (
    term === "" ||
    choice.label.toLocaleLowerCase().includes(term) ||
    choice.value.toLocaleLowerCase().includes(term)
  );
};

const choicesOf = (option: IntegrationCommandOption | undefined) =>
  option?.type === "boolean"
    ? [
        { value: "true", label: m.app_commands_boolean_yes() },
        { value: "false", label: m.app_commands_boolean_no() },
      ]
    : (option?.choices ?? []);

const choiceEntries = ({ option, query }: CommandOptionEntriesOptions): CommandOptionEntries => ({
  status: "ready",
  get entries() {
    const current = option();

    return Array.map(
      Array.filter(choicesOf(current), (choice) => matches(choice, query())),
      (choice): CommandOptionEntry => ({
        key: choice.value,
        label: choice.label,
        value: current?.type === "boolean" ? choice.value === "true" : choice.value,
      }),
    );
  },
});

const mentionValue = (item: MentionSuggestionItem): IntegrationCommandValue =>
  item.type === "circle"
    ? { kind: "circle", circleId: item.id, name: item.text }
    : { kind: "member", memberId: item.id, name: item.text };

const mentionEntries = (
  type: "person" | "circle",
  { query }: CommandOptionEntriesOptions,
): CommandOptionEntries => {
  const adapter = useOptionalMentionAdapter();
  const state = new MentionSuggestionState();

  state.typeFilter = type;

  $effect(() =>
    state.runSearch(query(), adapter?.search, adapter?.getDefaultItems, adapter?.instant),
  );

  return {
    get status() {
      if (state.items.length > 0) return "ready";
      if (state.loading) return "loading";

      return state.failed ? "failed" : "ready";
    },
    get entries() {
      return Array.map(state.items, (item) => ({
        key: `${item.type}:${item.id}`,
        label: item.text,
        detail: item.subtitle ?? undefined,
        value: mentionValue(item),
        mention: item,
      }));
    },
  };
};

const UNAVAILABLE: CommandOptionEntries = { status: "failed", entries: [] };

const appObjectEntries = (
  adapter: IntegrationSlashAdapter,
  { app, option, query }: CommandOptionEntriesOptions,
): CommandOptionEntries => {
  const search = useIntegrationSearch({
    adapter: () => adapter,
    appId: () => app().appId,
    kind: () => option()?.objectKind ?? "",
    query,
  });

  return {
    get status() {
      const { waiting, failure } = search.current;

      if (waiting) return "loading";

      return failure ? "failed" : "ready";
    },
    get entries() {
      return Array.map(
        search.current.results,
        (result): CommandOptionEntry => ({
          key: result.url,
          label: result.title,
          detail: result.subtitle,
          status: result.status,
          value: { kind: "appObject", id: result.url, title: result.title },
        }),
      );
    },
  };
};

const TEXT: CommandOptionEntries = { status: "text", entries: [] };

export const useCommandOptionEntries = (options: CommandOptionEntriesOptions) => {
  const slash = useIntegrationSlashAdapter();

  return Match.value(untrack(() => options.option()?.type)).pipe(
    Match.when("choice", () => choiceEntries(options)),
    Match.when("boolean", () => choiceEntries(options)),
    Match.when("member", () => mentionEntries("person", options)),
    Match.when("circle", () => mentionEntries("circle", options)),
    Match.when("appObject", () =>
      slash === undefined ? UNAVAILABLE : appObjectEntries(slash, options),
    ),
    Match.orElse(() => TEXT),
  );
};
