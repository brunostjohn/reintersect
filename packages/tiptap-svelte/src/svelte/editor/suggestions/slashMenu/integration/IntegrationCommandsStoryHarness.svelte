<script module lang="ts">
  import type { IntegrationCommandApp, IntegrationCommandOption } from "./types.ts";
  import {
    type CommandStorySearch,
    STORY_COMMAND_APP,
    STORY_DEPLOY,
    STORY_DEPLOYMENT,
    STORY_ENV,
    STORY_LOGS,
    STORY_LONG_APP,
    STORY_NOTIFY,
    STORY_REPLICAS,
    STORY_SERVICE,
    STORY_TRACKER_APP,
  } from "./commandStoryFixtures.ts";

  export type CommandMenuStoryMode =
    | "oneApp"
    | "apps"
    | "formatBlocks"
    | "long"
    | "narrow"
    | "wide";

  export type CommandPickerStoryMode =
    | "choices"
    | "picked"
    | "members"
    | "objects"
    | "loading"
    | "failed"
    | "empty"
    | "text"
    | "command";

  interface MenuStory {
    readonly apps: ReadonlyArray<IntegrationCommandApp>;
    readonly frame: number;
    readonly menuWidth: number;
    readonly composer: string;
  }

  interface PickerStory {
    readonly option?: IntegrationCommandOption;
    readonly query: string;
    readonly selected?: string;
    readonly more: ReadonlyArray<IntegrationCommandOption>;
    readonly search: CommandStorySearch;
  }

  const CHAT = "Message #launch";

  const MENUS: Readonly<Record<CommandMenuStoryMode, MenuStory>> = {
    oneApp: { apps: [STORY_COMMAND_APP], frame: 560, menuWidth: 560, composer: CHAT },
    apps: {
      apps: [STORY_COMMAND_APP, STORY_TRACKER_APP],
      frame: 560,
      menuWidth: 560,
      composer: CHAT,
    },
    formatBlocks: { apps: [], frame: 720, menuWidth: 640, composer: "Write a post…" },
    long: { apps: [STORY_LONG_APP, STORY_COMMAND_APP], frame: 560, menuWidth: 560, composer: CHAT },
    narrow: {
      apps: [STORY_LONG_APP, STORY_COMMAND_APP],
      frame: 340,
      menuWidth: 340,
      composer: CHAT,
    },
    wide: {
      apps: [STORY_COMMAND_APP],
      frame: 920,
      menuWidth: EDITOR_SLASH_MENU_MAX_WIDTH_PX,
      composer: "Write a post…",
    },
  };

  const PICKERS: Readonly<Record<CommandPickerStoryMode, PickerStory>> = {
    choices: { option: STORY_ENV, query: "", more: [STORY_REPLICAS], search: "results" },
    picked: {
      option: STORY_ENV,
      query: "Production",
      selected: "Production",
      more: [],
      search: "results",
    },
    members: { option: STORY_NOTIFY, query: "", more: [], search: "results" },
    objects: { option: STORY_DEPLOYMENT, query: "web", more: [], search: "results" },
    loading: { option: STORY_DEPLOYMENT, query: "web", more: [], search: "loading" },
    failed: { option: STORY_DEPLOYMENT, query: "web", more: [], search: "failed" },
    empty: { option: STORY_ENV, query: "qa", more: [STORY_NOTIFY], search: "results" },
    text: {
      option: STORY_SERVICE,
      query: "api",
      more: [STORY_REPLICAS, STORY_NOTIFY],
      search: "results",
    },
    command: { query: "", more: STORY_LOGS.options, search: "results" },
  };
</script>

<script lang="ts">
  import type { SlashMenuItem } from "#svelte/editor/suggestions/slashMenu/types.ts";
  import { IntegrationBlock } from "@reintersect/tiptap/isomorphic";
  import { COMPACT_MENU_CONTENT_CLASS, cn } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { Editor } from "@tiptap/core";
  import { StarterKit } from "@tiptap/starter-kit";
  import { onDestroy, onMount, untrack } from "svelte";
  import { blocks } from "#svelte/editor/suggestions/slashMenu/blocks.ts";
  import {
    EDITOR_SLASH_MENU_MAX_WIDTH_PX,
    SLASH_MENU_WIDTH_CLASS,
  } from "#svelte/editor/suggestions/slashMenu/menuFrame.ts";
  import SlashMenu from "#svelte/editor/suggestions/slashMenu/SlashMenu.svelte";
  import { slashMenuSegments } from "#svelte/editor/suggestions/slashMenu/segments.ts";
  import { setMentionAdapter } from "#svelte/nodes/mention/searchContext.ts";
  import { setIntegrationSlashAdapter } from "./adapter.ts";
  import CommandOptionPicker from "./CommandOptionPicker.svelte";
  import { STORY_PEOPLE, storyCommandAdapter } from "./commandStoryFixtures.ts";
  import { integrationCommandItems } from "./commands.ts";
  import { integrationSlashItems } from "./items.ts";

  interface Props {
    menu?: CommandMenuStoryMode;
    picker?: CommandPickerStoryMode;
  }

  const { menu, picker }: Props = $props();

  const menuStory = untrack(() => (menu === undefined ? undefined : MENUS[menu]));
  const pickerStory = untrack(() => (picker === undefined ? undefined : PICKERS[picker]));
  const adapter = storyCommandAdapter(pickerStory?.search ?? "results");
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });

  let editor = $state<Editor>();
  let slashMenu = $state<SlashMenu>();
  let picked = $state("");

  setIntegrationSlashAdapter(adapter);
  setMentionAdapter({
    search: () => Promise.resolve(STORY_PEOPLE),
    getDefaultItems: () => ({ items: STORY_PEOPLE, loading: false }),
  });

  const menuItems = (current: Editor, story: MenuStory): SlashMenuItem[] => [
    ...blocks,
    ...integrationCommandItems({ apps: story.apps, choose: () => undefined }),
    ...integrationSlashItems({
      adapter,
      editor: current,
      target: { kind: "circle", circleId: "circle_story" },
    }),
  ];

  onMount(() => {
    const instance = new Editor({ extensions: [StarterKit, IntegrationBlock().baseNodeCreate()] });
    editor = instance;

    return () => instance.destroy();
  });

  onDestroy(() => client.clear());
</script>

<svelte:window
  onkeydown={(event) => {
    if (editor) slashMenu?.onKeyDown({ event, view: editor.view, range: { from: 1, to: 2 } });
  }}
/>

<QueryClientProvider {client}>
  <div class="flex min-h-screen flex-col gap-2 bg-background p-4 text-foreground">
    {#if menuStory && editor}
      {@const items = menuItems(editor, menuStory)}
      <div class="flex flex-col gap-2" style:--slash-menu-frame-width="{menuStory.menuWidth}px">
        <SlashMenu
          bind:this={slashMenu}
          {editor}
          {items}
          range={{ from: 1, to: 2 }}
          menuLabel="Insert"
          segments={slashMenuSegments(items)}
          onNoResultsSelect={() => undefined}
        />
        <div
          class="flex h-12 items-center rounded-3xl border border-muted-foreground/15 bg-muted/35 px-4 text-sm text-muted-foreground"
          style:width="{menuStory.frame}px"
        >
          {menuStory.composer}
        </div>
      </div>
    {:else if pickerStory}
      <div class="flex flex-col gap-2" style:--slash-menu-frame-width="560px">
        <div
          class={cn(COMPACT_MENU_CONTENT_CLASS, SLASH_MENU_WIDTH_CLASS, "flex max-h-[24rem] flex-col overflow-hidden p-0")}
        >
          <CommandOptionPicker
            app={STORY_COMMAND_APP}
            command={pickerStory.option === undefined ? STORY_LOGS : STORY_DEPLOY}
            option={pickerStory.option}
            query={pickerStory.query}
            selected={pickerStory.selected}
            more={pickerStory.more}
            listId="story-command-values"
            aboutId="story-command-about"
            onPick={(entry) => {
              picked = entry.label;
            }}
            onAdd={(option) => {
              picked = option.name;
            }}
          />
        </div>
        <p role="status" class="text-xs text-muted-foreground">{picked}</p>
      </div>
    {/if}
  </div>
</QueryClientProvider>
