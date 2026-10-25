<script lang="ts">
  import type { StoryZeroMutation } from "$lib/components/agents/storyZero";
  import type {
    StoryTheme,
    StoryWidth,
  } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { CircleRecheckScenario, PromiseStoryLoad } from "./promiseRecheckStoryFixtures";
  import { Option, Schema } from "effect";
  import { SvelteSet } from "svelte/reactivity";
  import ChatExtrasPlaygroundScope from "$lib/components/chatSurface/ChatExtrasPlaygroundScope.svelte";
  import ChatStoryProvider, {
    CHAT_STORY_TEAM,
    type ChatStoryViewFor,
  } from "$lib/components/circleChat/chat/ChatStoryProvider.svelte";
  import ChatStoryRows from "$lib/components/circleChat/chat/ChatStoryRows.svelte";
  import { CHAT_SCENARIOS } from "$lib/components/circleChat/chat/chatScenarioFixtures";
  import {
    CHAT_STORY_NOW,
    message,
    STORY_LABELS,
    STORY_PEOPLE,
  } from "$lib/components/circleChat/chat/chatStoryFixtures";
  import {
    CIRCLE_REDATE_MESSAGE_ID,
    circlePromisesViewFor,
  } from "$lib/components/dms/dmExtrasStoryFixtures";
  import { DM_STORY_VIEWER } from "$lib/components/dms/dmStoryFixtures";
  import { CIRCLE_RECHECK_ROWS, circleRecheckViewFor } from "./promiseRecheckStoryFixtures";

  interface Props {
    redated?: boolean;
    probable?: boolean;
    recheck?: CircleRecheckScenario;
    load?: PromiseStoryLoad;
    failActions?: boolean;
    theme?: StoryTheme;
    width?: StoryWidth;
  }

  const {
    redated = false,
    probable = false,
    recheck,
    load = "ready",
    failActions = false,
    theme,
    width = "main",
  }: Props = $props();

  const story = CHAT_SCENARIOS.conversation;
  const redate = message({
    id: CIRCLE_REDATE_MESSAGE_ID,
    author: STORY_PEOPLE.THEO,
    minutes: 10,
    conversation: STORY_LABELS.TYPING,
    text: ["make that tomorrow morning, I'm out tonight"],
  });

  const decodePromiseArgs = Schema.decodeUnknownOption(Schema.Struct({ id: Schema.String }));

  const reopenedIds = new SvelteSet<string>();

  const added = $derived.by(() => {
    if (recheck !== undefined) return CIRCLE_RECHECK_ROWS[recheck];

    return redated ? [redate] : [];
  });
  const rows = $derived([...story.rows, ...added]);
  const viewFor: ChatStoryViewFor = $derived(
    recheck === undefined
      ? circlePromisesViewFor({
          teamId: CHAT_STORY_TEAM.id,
          now: CHAT_STORY_NOW,
          redated,
          probable,
        })
      : circleRecheckViewFor({
          scenario: recheck,
          teamId: CHAT_STORY_TEAM.id,
          now: CHAT_STORY_NOW,
          load,
          reopenedIds,
        }),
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
  viewFor={(queryName, args) => viewFor(queryName, args)}
  {mutate}
  memberId={DM_STORY_VIEWER.id}
  {theme}
  {width}
>
  <ChatExtrasPlaygroundScope now={CHAT_STORY_NOW}>
    <div class="mx-auto flex w-full max-w-3xl flex-col pb-6" data-promise-circle-story="">
      <ChatStoryRows {rows} starts={story.starts} />
    </div>
  </ChatExtrasPlaygroundScope>
</ChatStoryProvider>
