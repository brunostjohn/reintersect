<script module lang="ts">
  const MINUTE_MS = 60_000;
</script>

<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type { AppActionStoryScene, AppActionStoryState } from "./chatAppActionStoryFixtures";
  import { untrack } from "svelte";
  import DmChat from "$lib/components/dms/DmChat.svelte";
  import { DM_STORY_PARTNER_RUNS, dmAppAnswer } from "$lib/components/dms/dmAppStoryFixtures";
  import {
    DM_STORY_NOW,
    DM_STORY_PARTNER,
    DM_STORY_THREAD,
    DM_STORY_VIEWER,
    dmViewFor,
  } from "$lib/components/dms/dmStoryFixtures";
  import {
    IntegrationInstalledApps,
    provideIntegrationInstalledApps,
  } from "$lib/components/editor/adapters/integrationApps.svelte";
  import { provideIntegrationMessageActionRunner } from "$lib/components/editor/adapters/integrationMessageActionContext";
  import ChatStoryProvider from "./ChatStoryProvider.svelte";
  import CircleChatList from "./CircleChatList.svelte";
  import {
    APP_ACTION_ANSWER_ID,
    APP_ACTION_CIRCLE_ME,
    APP_ACTION_SAM,
    APP_ACTION_STORY_APPS,
    answeringInvocation,
    appActionInvocations,
    appActionViewFor,
    appAnswerEntry,
    sharedInvocations,
  } from "./chatAppActionStoryFixtures";
  import {
    STREAM_STORY_NOW,
    STREAM_STORY_ROWS,
    STREAM_STORY_TEAM,
    STREAM_STORY_VIEWER,
    streamViewFor,
  } from "./streamStoryFixtures";

  interface Props {
    surface?: "circle" | "dm";
    state?: AppActionStoryState;
    scene?: AppActionStoryScene;
    theme?: StoryTheme;
  }

  const {
    surface = "circle",
    state: loadState = "populated",
    scene = "mix",
    theme,
  }: Props = $props();

  let answered = $state(false);

  const circle = untrack(() => surface === "circle");
  const viewerId = circle ? STREAM_STORY_VIEWER : DM_STORY_VIEWER.id;
  const now = circle ? STREAM_STORY_NOW : DM_STORY_NOW;
  const me = circle ? APP_ACTION_CIRCLE_ME : DM_STORY_VIEWER;
  const circleIds = STREAM_STORY_ROWS.flatMap(({ messageId }) => (messageId ? [messageId] : []));
  const dmIds = DM_STORY_THREAD.filter(({ kind }) => kind === "message").map(({ id }) => id);
  const lastAt = Math.max(...STREAM_STORY_ROWS.map(({ createdAt }) => createdAt));
  const answering = answeringInvocation({
    viewerId,
    now,
    place: circle ? { teamId: STREAM_STORY_TEAM.id } : { partnerMemberId: DM_STORY_PARTNER.id },
  });
  const shared = circle ? sharedInvocations(now) : DM_STORY_PARTNER_RUNS;
  const answerLines = ["api 4211 is live in production."];

  const own = $derived.by(() => {
    if (scene === "others") return [];
    if (scene === "answering") return answered ? [] : [answering];

    return appActionInvocations({
      target: circle ? (circleIds.at(-2) ?? "") : (dmIds.at(-2) ?? ""),
      field: circle ? "targetCommentId" : "targetMessageId",
      viewerId,
      now,
    });
  });
  const others = $derived(scene === "answering" ? [] : shared);
  const samAnswer = appAnswerEntry({
    id: "app-answer-sam",
    text: "web 1187 is live on staging.",
    at: lastAt + MINUTE_MS,
    invocation: { ...answering, id: "invocation-sam-done", optionsSummary: "web · staging" },
    invoker: APP_ACTION_SAM,
  });
  const circleRows = $derived([
    ...STREAM_STORY_ROWS,
    ...(scene === "mix" ? [samAnswer] : []),
    ...(answered
      ? [
          appAnswerEntry({
            id: APP_ACTION_ANSWER_ID,
            text: answerLines.join(" "),
            at: lastAt + 2 * MINUTE_MS,
            invocation: answering,
            invoker: me,
          }),
        ]
      : []),
  ]);
  const dmMessages = $derived([
    ...DM_STORY_THREAD,
    ...(answered
      ? [
          dmAppAnswer({
            id: APP_ACTION_ANSWER_ID,
            at: DM_STORY_NOW + MINUTE_MS,
            lines: answerLines,
            invocation: answering,
            invoker: DM_STORY_VIEWER,
          }),
        ]
      : []),
  ]);
  const appsView = $derived(appActionViewFor({ state: loadState, own, shared: others, me }));
  const chatView = $derived(
    circle
      ? streamViewFor({ state: "populated", readThrough: null, rows: circleRows })
      : dmViewFor({ state: "populated", messages: dmMessages }),
  );

  provideIntegrationInstalledApps(
    new IntegrationInstalledApps(() => ({ apps: APP_ACTION_STORY_APPS, connectors: [] })),
  );
  provideIntegrationMessageActionRunner(() => new Promise(() => undefined));
</script>

<ChatStoryProvider
  viewFor={(queryName, args) => appsView(queryName) ?? chatView(queryName, args)}
  memberId={viewerId}
  team={STREAM_STORY_TEAM}
  composer={!circle}
  {theme}
>
  {#if scene === "answering"}
    <!-- i18n-ignore: story control that stands in for the app answering -->
    <button
      type="button"
      class="self-start rounded-md border border-border/70 px-3 py-1 text-[13px]"
      data-story-answer=""
      disabled={answered}
      onclick={() => (answered = true)}
    >
      Answer now
    </button>
  {/if}

  <div
    class="h-[70vh] min-h-[480px] overflow-hidden rounded-lg border border-border/70"
    data-chat-app-actions-story=""
  >
    {#if circle}
      <CircleChatList
        teamId={STREAM_STORY_TEAM.id}
        teamSlug={STREAM_STORY_TEAM.slug}
        now={STREAM_STORY_NOW}
      />
    {:else}
      <DmChat partnerId={DM_STORY_PARTNER.id} now={DM_STORY_NOW} />
    {/if}
  </div>
</ChatStoryProvider>
