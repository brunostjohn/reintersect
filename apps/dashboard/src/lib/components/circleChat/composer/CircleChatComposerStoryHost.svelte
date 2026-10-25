<script lang="ts">
  import type { AuthContext } from "$lib/components/authGuard/types";
  import type {
    StoryTheme,
    StoryWidth,
  } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import type {
    ComposerStoryConnection,
    ComposerStoryModel,
    ComposerStoryScenario,
  } from "./composerStoryFixtures";
  import { m } from "@reintersect/copy/messages";
  import { plainTextFromContent } from "@reintersect/tiptap/isomorphic";
  import {
    setCustomEmojiAdapter,
    setMentionAdapter,
    UPLOAD_PROVIDER_CONTEXT_KEY,
  } from "@reintersect/tiptap-svelte";
  import { Toaster } from "@reintersect/ui";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { Option, Schema } from "effect";
  import { setContext, untrack } from "svelte";
  import { COMPLETE, type StoryZeroMutation, setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { provideStagedUploader } from "$lib/components/chatSurface/staged/stagedUploader.svelte";
  import { provideChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import PaneComposer from "$lib/components/circleChat/pane/PaneComposer.svelte";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import {
    IntegrationInstalledApps,
    provideIntegrationInstalledApps,
  } from "$lib/components/editor/adapters/integrationApps.svelte";
  import { makeStoryCustomEmojiStore } from "$lib/customEmoji/storyCustomEmoji";
  import { setSendKeyPreferencesContext } from "$lib/preferences/context";
  import { setRealtimeActivityContext } from "$lib/realtimeActivity";
  import { setActiveCircleContext } from "$lib/stores/activeCircle.svelte";
  import { setIdleContext } from "$lib/stores/idle.svelte";
  import ChatComposerPlaceholder from "./ChatComposerPlaceholder.svelte";
  import CircleChatComposer from "./CircleChatComposer.svelte";
  import { provideChatFileUpload } from "./chatFileUpload";
  import { STORY_COMMAND_INSTALLS } from "./commandStoryFixtures";
  import {
    ADA_REPLY_TARGET,
    COMPOSER_STORY_CONNECTIONS,
    COMPOSER_STORY_MODEL_PROVIDERS,
    draftStorageKey,
    REPLY_TARGETS,
    STORY_AUTH,
    STORY_CIRCLE_NAME,
    STORY_DRAFTS,
    STORY_PANE_POST_ID,
    STORY_PANE_TITLE,
    storyFileUpload,
    storyMentionAdapter,
    storyUploadProvider,
  } from "./composerStoryFixtures";

  interface Props {
    scenario?: ComposerStoryScenario;
    model?: ComposerStoryModel;
    connection?: ComposerStoryConnection;
    theme?: StoryTheme;
    width?: StoryWidth;
  }

  interface SentMessage {
    readonly id: string;
    readonly text: string;
    readonly uploads: number;
    readonly reply: boolean;
    readonly filed: boolean;
  }

  const {
    scenario = "empty",
    model = "ready",
    connection = "none",
    theme,
    width = "column",
  }: Props = $props();

  const SentArgs = Schema.Struct({
    id: Schema.String,
    content: Schema.Struct({ content: Schema.optional(Schema.Array(Schema.Any)) }),
    replyToMessageId: Schema.optional(Schema.String),
    postId: Schema.optional(Schema.String),
  });
  const UPLOAD_TYPES = new Set(["image", "file", "video"]);
  const AUTH_CONTEXT: AuthContext = {
    ...STORY_AUTH,
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  };

  const storyScenario = untrack(() => scenario);
  const modelProviders = COMPOSER_STORY_MODEL_PROVIDERS[untrack(() => model)];
  const circleConnection = COMPOSER_STORY_CONNECTIONS[untrack(() => connection)];
  const storyViews: Readonly<Record<string, unknown>> = {
    "ai.modelProviders": modelProviders,
    "connect.forCircle": circleConnection,
    ...(storyScenario === "commands" ? { "circles.byId": { external: false } } : {}),
  };
  const teamId = `team-composer-${storyScenario}`;
  const pane =
    storyScenario === "pane" || storyScenario === "paneParity" || storyScenario === "paneDeferred";

  let replyTarget = $state(REPLY_TARGETS[storyScenario] ?? null);
  let sent = $state<SentMessage[]>([]);

  const seed = STORY_DRAFTS[storyScenario];
  if (seed) {
    localStorage.setItem(
      draftStorageKey("circleChat", teamId),
      JSON.stringify({ content: seed, updatedAt: Date.now() }),
    );
  } else {
    localStorage.removeItem(draftStorageKey("circleChat", teamId));
  }
  localStorage.removeItem(draftStorageKey("circleChatPane", STORY_PANE_POST_ID));

  const recordSend = ({ args }: StoryZeroMutation) => {
    if (storyScenario === "sendFails") {
      return Promise.reject(new Error("The circle is busy right now"));
    }

    const decoded = Schema.decodeUnknownOption(SentArgs)(args);
    if (Option.isNone(decoded)) return Promise.resolve();

    const { id, content, replyToMessageId, postId } = decoded.value;
    const blocks = content.content ?? [];

    sent = [
      ...sent,
      {
        id,
        text: plainTextFromContent({ type: "doc", content: [...blocks] }),
        uploads: blocks.filter((block) => UPLOAD_TYPES.has(block?.type)).length,
        reply: replyToMessageId !== undefined,
        filed: postId !== undefined,
      },
    ];

    return Promise.resolve();
  };

  setQueryClientContext(new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  setContext(AUTH_CTX_KEY, AUTH_CONTEXT);
  setStoryZero(
    (queryName) => ({
      current: queryName === undefined ? undefined : storyViews[queryName],
      details: COMPLETE,
    }),
    recordSend,
  );
  setSendKeyPreferencesContext(AUTH_CONTEXT.userId);
  setIdleContext();
  setActiveCircleContext();
  setContext(UPLOAD_PROVIDER_CONTEXT_KEY, storyUploadProvider);
  provideChatFileUpload(storyFileUpload);
  provideStagedUploader();
  setMentionAdapter(storyMentionAdapter);
  if (storyScenario === "commands") {
    provideIntegrationInstalledApps(
      new IntegrationInstalledApps(() => ({ apps: STORY_COMMAND_INSTALLS, connectors: [] })),
    );
  }
  setCustomEmojiAdapter(makeStoryCustomEmojiStore(() => ({ circles: [] })));
  provideChatInteraction({
    teamId: () => teamId,
    teamSlug: () => "launch",
    postId: () => (pane ? STORY_PANE_POST_ID : undefined),
  });

  const activity = setRealtimeActivityContext();
  activity.registerTypingScope = () => () => undefined;
  activity.pulseTyping = () => undefined;
  activity.stopTyping = () => undefined;
  activity.getTypers = () => [];

  const toggleReply = () => {
    replyTarget = replyTarget ? null : ADA_REPLY_TARGET;
  };
</script>

<PrimitiveStoryFrame {theme} {width}>
  <div class="flex min-h-[70dvh] flex-col justify-end gap-3 rounded-xl border border-border/70">
    {#if storyScenario === "replyToggle"}
      <button
        type="button"
        class="mx-4 mt-4 self-start rounded-full border border-border/70 px-3 py-1.5 text-xs font-medium hover:bg-muted"
        onclick={toggleReply}
      >
        {replyTarget ? "Clear the reply" : "Reply to Ada"}
      </button>
    {/if}

    <ol class="flex flex-col gap-2 px-4 pt-4" aria-label="Sent messages">
      {#each sent as message (message.id)}
        <li class="rounded-lg bg-muted/40 px-3 py-2 text-sm">
          <p class="whitespace-pre-wrap break-words">{message.text}</p>
          <p class="mt-1 text-[11px] text-muted-foreground">
            {message.uploads}
            uploads · {message.reply ? "inline reply" : "no reply"} ·
            {message.filed ? "pre-filed" : "unfiled"}
          </p>
        </li>
      {:else}
        <li class="text-xs text-muted-foreground">Sent messages show up here</li>
      {/each}
    </ol>

    {#if storyScenario === "paneParity"}
      <ChatComposerPlaceholder placeholder={m.circle_chat_pane_composer_placeholder()} />
      <PaneComposer
        {teamId}
        circleName={STORY_CIRCLE_NAME}
        postId={STORY_PANE_POST_ID}
        ready
        autofocus={false}
      />
    {:else if storyScenario === "paneDeferred"}
      <PaneComposer
        {teamId}
        circleName={STORY_CIRCLE_NAME}
        postId={STORY_PANE_POST_ID}
        ready={false}
        autofocus={false}
      />
    {:else}
      <CircleChatComposer
        {teamId}
        circleName={STORY_CIRCLE_NAME}
        postId={pane ? STORY_PANE_POST_ID : undefined}
        conversationTitle={pane ? STORY_PANE_TITLE : undefined}
        {replyTarget}
        onclearreply={() => {
          replyTarget = null;
        }}
      />
    {/if}
  </div>
  <Toaster />
</PrimitiveStoryFrame>
