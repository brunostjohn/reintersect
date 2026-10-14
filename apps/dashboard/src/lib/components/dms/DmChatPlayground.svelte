<script module lang="ts">
  export type DmStoryRows = "thread" | "attachments" | "calls" | "long";
</script>

<script lang="ts">
  import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
  import type {
    StoryTheme,
    StoryWidth,
  } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { PromiseRecheckScenario } from "$lib/components/dms/promises/promiseRecheckStoryFixtures";
  import type { DmCirclesState, DmExtrasLoad, DmExtrasScenario } from "./dmExtrasStoryFixtures";
  import type { DmStoryState } from "./dmStoryFixtures";
  import { Option, Schema } from "effect";
  import { SvelteSet } from "svelte/reactivity";
  import ChatStoryProvider from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import { PROMISE_RECHECK_STORIES } from "$lib/components/dms/promises/promiseRecheckStoryFixtures";
  import DmChat from "./DmChat.svelte";
  import { DM_EXTRAS_STORIES, dmExtrasViewFor } from "./dmExtrasStoryFixtures";
  import {
    DM_STORY_ATTACHMENTS,
    DM_STORY_CALLS,
    DM_STORY_NOW,
    DM_STORY_PARTNER,
    DM_STORY_THREAD,
    DM_STORY_VIEWER,
    dmStoryMessages,
    dmViewFor,
  } from "./dmStoryFixtures";

  interface Props {
    state?: DmStoryState;
    rows?: DmStoryRows;
    unreadCount?: number;
    extras?: DmExtrasScenario;
    recheck?: PromiseRecheckScenario;
    extrasLoad?: DmExtrasLoad;
    extrasFlag?: boolean;
    failActions?: boolean;
    circles?: DmCirclesState;
    theme?: StoryTheme;
    width?: StoryWidth;
  }

  const {
    state = "populated",
    rows = "thread",
    unreadCount = 0,
    extras,
    recheck,
    extrasLoad,
    extrasFlag,
    failActions = false,
    circles,
    theme,
    width = "main",
  }: Props = $props();

  const ROWS = {
    thread: DM_STORY_THREAD,
    attachments: DM_STORY_ATTACHMENTS,
    calls: DM_STORY_CALLS,
    long: dmStoryMessages(200),
  };

  const decodePromiseArgs = Schema.decodeUnknownOption(Schema.Struct({ id: Schema.String }));

  const reopenedIds = new SvelteSet<string>();

  const extrasStory = $derived.by(() => {
    if (recheck !== undefined) return PROMISE_RECHECK_STORIES[recheck];

    return extras === undefined ? undefined : DM_EXTRAS_STORIES[extras];
  });
  const messages = $derived(extrasStory?.messages ?? ROWS[rows]);
  const viewFor = $derived(dmViewFor({ state, messages, unreadCount }));
  const extrasViewFor = $derived(
    extrasStory === undefined
      ? undefined
      : dmExtrasViewFor({ story: extrasStory, circles, load: extrasLoad, reopenedIds }),
  );

  const mutate = ({ mutatorName, args }: StoryZeroMutation) => {
    if (mutatorName !== "promise.reopen") return Promise.resolve();
    if (failActions) return Promise.reject(new Error("The promise could not be reopened"));

    const decoded = decodePromiseArgs(args);

    if (Option.isSome(decoded)) reopenedIds.add(decoded.value.id);

    return Promise.resolve();
  };
</script>

<ChatStoryProvider
  viewFor={(queryName, args) => extrasViewFor?.(queryName, args) ?? viewFor(queryName, args)}
  {mutate}
  memberId={DM_STORY_VIEWER.id}
  composer
  {theme}
  {width}
>
  <div
    class="h-[70vh] min-h-[480px] overflow-hidden rounded-lg border border-border/70"
    data-dm-chat-story=""
  >
    <DmChat partnerId={DM_STORY_PARTNER.id} now={DM_STORY_NOW} extras={extrasFlag} />
  </div>
</ChatStoryProvider>
