<script module lang="ts">
  import { defineMeta } from "@storybook/addon-svelte-csf";
  import SlackArchiveHeaderEntry from "./SlackArchiveHeaderEntry.svelte";

  const { Story } = defineMeta({
    title: "Dashboard/Slack archive/Circle entry",
    component: SlackArchiveHeaderEntry,
  });

  type StoryState = "loading" | "error" | "empty" | "populated" | "one-channel";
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

  const stateOf = (args: unknown): StoryState => {
    if (typeof args !== "object" || args === null) return "loading";
    if ("circleSlug" in args) return String(args.circleSlug) as StoryState;

    return "loading";
  };

  setStoryZero((_queryName, args) => {
    const state = stateOf(args);

    if (state === "loading") return { current: [], details: UNKNOWN };
    if (state === "error") return { current: [], details: ERRORED };
    if (state === "one-channel") {
      return {
        current: [{ id: "channel-1", name: "ext-reintersect", messagesImported: 50 }],
        details: COMPLETE,
      };
    }

    return { current: state === "populated" ? CHANNELS : [], details: COMPLETE };
  });
</script>

{#snippet sidebar(slug: StoryState)}
  <aside class="w-[260px] p-4">
    <SlackArchiveHeaderEntry {slug} placement="sidebar" class="-mt-1 mb-5" />
    <p class={BOOKMARK_SECTION_TITLE_CLASS}>{m.common_labels_members()}</p>
  </aside>
{/snippet}

{#snippet inline(slug: StoryState, width: string)}
  <div class={`${width} p-4`}>
    <SlackArchiveHeaderEntry {slug} class="mt-1.5 pl-2" />
  </div>
{/snippet}

<Story asChild name="Sidebar loading"> {@render sidebar("loading")} </Story>

<Story asChild name="Sidebar error"> {@render sidebar("error")} </Story>

<Story asChild name="Sidebar empty"> {@render sidebar("empty")} </Story>

<Story asChild name="Sidebar one channel"> {@render sidebar("one-channel")} </Story>

<Story asChild name="Sidebar merged channels"> {@render sidebar("populated")} </Story>

<Story asChild name="Inline tablet"> {@render inline("populated", "w-[40rem]")} </Story>

<Story asChild name="Inline phone"> {@render inline("populated", "w-[343px]")} </Story>
