<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import ChatArchiveHeaderEntry from "./ChatArchiveHeaderEntry.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Chat archive/Circle entry",
    component: ChatArchiveHeaderEntry,
  });

  type StoryState =
    | "loading"
    | "error"
    | "empty"
    | "populated"
    | "one-channel"
    | "both"
    | "discord";
</script>

<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";
  import { BOOKMARK_SECTION_TITLE_CLASS } from "$lib/components/teams/bookmarks/bookmarkRowStyles";

  const CHANNELS = [
    { id: "channel-1", name: "eng", messagesImported: 904 },
    { id: "channel-2", name: "incident-2024-03", messagesImported: 212 },
    { id: "channel-3", name: "eng-standup", messagesImported: 88 },
  ];

  const DISCORD_CHANNELS = [
    { id: "channel-d1", name: "general", messagesImported: 1204 },
    { id: "channel-d2", name: "help-forum", messagesImported: 176 },
  ];

  const stateOf = (args: unknown): StoryState => {
    if (typeof args !== "object" || args === null) return "loading";
    if ("circleSlug" in args) return String(args.circleSlug) as StoryState;

    return "loading";
  };

  const providerOf = (args: unknown) =>
    typeof args === "object" && args !== null && "provider" in args
      ? String(args.provider)
      : "slack";

  const discordChannels = (state: StoryState) =>
    state === "both" || state === "discord" ? DISCORD_CHANNELS : [];

  const slackChannels = (state: StoryState) => {
    if (state === "discord") return [];
    if (state === "one-channel") {
      return [{ id: "channel-1", name: "ext-reintersect", messagesImported: 50 }];
    }

    return state === "populated" || state === "both" ? CHANNELS : [];
  };

  setStoryZero((_queryName, args) => {
    const state = stateOf(args);
    const provider = providerOf(args);

    if (state === "loading") return { current: [], details: UNKNOWN };
    if (state === "error") return { current: [], details: ERRORED };

    return {
      current: provider === "discord" ? discordChannels(state) : slackChannels(state),
      details: COMPLETE,
    };
  });
</script>

{#snippet sidebar(slug: StoryState)}
  <aside class="w-[260px] p-4">
    <ChatArchiveHeaderEntry {slug} placement="sidebar" class="-mt-1 mb-5" />
    <p class={BOOKMARK_SECTION_TITLE_CLASS}>{m.common_labels_members()}</p>
  </aside>
{/snippet}

{#snippet inline(slug: StoryState, width: string)}
  <div class={`${width} p-4`}>
    <ChatArchiveHeaderEntry {slug} class="mt-1.5 pl-2" />
  </div>
{/snippet}

<Story asChild name="Sidebar loading"> {@render sidebar("loading")} </Story>

<Story asChild name="Sidebar error"> {@render sidebar("error")} </Story>

<Story asChild name="Sidebar empty"> {@render sidebar("empty")} </Story>

<Story asChild name="Sidebar one channel"> {@render sidebar("one-channel")} </Story>

<Story asChild name="Sidebar merged channels"> {@render sidebar("populated")} </Story>

<Story asChild name="Sidebar Discord only"> {@render sidebar("discord")} </Story>

<Story asChild name="Sidebar Slack and Discord"> {@render sidebar("both")} </Story>

<Story asChild name="Inline tablet"> {@render inline("populated", "w-[40rem]")} </Story>

<Story asChild name="Inline phone"> {@render inline("populated", "w-[343px]")} </Story>

<Story asChild name="Inline Slack and Discord tablet">
  {@render inline("both", "w-[40rem]")}
</Story>

<Story asChild name="Inline Slack and Discord phone"> {@render inline("both", "w-[343px]")} </Story>
