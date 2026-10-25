<script module lang="ts">
  import type { StoryZeroMutation, StoryZeroView } from "$lib/components/agents/storyZero";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";

  export type ChatStoryViewFor = (queryName: string | undefined, args: unknown) => StoryZeroView;

  export interface ChatStoryTeam {
    readonly id: string;
    readonly slug: string;
  }

  export const CHAT_STORY_TEAM: ChatStoryTeam = { id: "team-launch", slug: "launch" };

  export type ChatStoryMutate = (mutation: StoryZeroMutation) => Promise<void>;

  const NO_VIEW: ChatStoryViewFor = () => ({ current: undefined, details: COMPLETE });

  const NO_MUTATE: ChatStoryMutate = () => Promise.resolve();
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import type {
    StoryTheme,
    StoryWidth,
  } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { setCustomEmojiAdapter, UPLOAD_PROVIDER_CONTEXT_KEY } from "@reintersect/tiptap-svelte";
  import { Toaster } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { provideCallNoun } from "$lib/components/calls/callNoun.svelte";
  import StagedUploaderProvider from "$lib/components/chatSurface/staged/StagedUploaderProvider.svelte";
  import { provideChatFileUpload } from "$lib/components/circleChat/composer/chatFileUpload";
  import {
    storyFileUpload,
    storyUploadProvider,
  } from "$lib/components/circleChat/composer/composerStoryFixtures";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { setNotificationReadContext } from "$lib/components/notifications/readContext.svelte";
  import { makeStoryCustomEmojiAdapter, STORY_CUSTOM_EMOJI } from "$lib/customEmoji";
  import { setSendKeyPreferencesContext } from "$lib/preferences/context";
  import { setIdleContext } from "$lib/stores/idle.svelte";
  import { type ChatReplyTarget, provideChatInteraction } from "./chatInteraction.svelte";
  import { setStoryComposerContexts, setStoryTypingContext } from "./storyComposerContexts";

  interface Props {
    children: Snippet;
    viewFor?: ChatStoryViewFor;
    mutate?: ChatStoryMutate;
    memberId?: string;
    composer?: boolean;
    team?: ChatStoryTeam;
    theme?: StoryTheme;
    width?: StoryWidth;
    initialFocus?: string | null;
    initialReply?: ChatReplyTarget | null;
    typers?: ReadonlyArray<string>;
    dismissOnEscape?: boolean;
    class?: string;
    onopenconversation?: (postId: string) => void;
  }

  const {
    children,
    viewFor = NO_VIEW,
    mutate = NO_MUTATE,
    memberId = "member-story",
    composer = false,
    team = CHAT_STORY_TEAM,
    theme,
    width = "column",
    initialFocus = null,
    initialReply = null,
    typers = [],
    dismissOnEscape = false,
    class: className,
    onopenconversation,
  }: Props = $props();

  const session = untrack(() => ({
    memberId,
    orgId: "organization-story",
    userId: `user-${memberId}`,
  }));

  setContext(AUTH_CTX_KEY, {
    ...session,
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  });

  setCustomEmojiAdapter(makeStoryCustomEmojiAdapter(STORY_CUSTOM_EMOJI));
  setStoryZero(
    (queryName, args) => viewFor(queryName, args),
    (mutation) => mutate(mutation),
    session,
  );
  setIdleContext();
  provideCallNoun(() => "meeting");
  setNotificationReadContext();
  setSendKeyPreferencesContext(session.userId);

  const typing = untrack(() => typers);
  if (untrack(() => composer)) setStoryComposerContexts(typing);
  else setStoryTypingContext(typing);
  setContext(UPLOAD_PROVIDER_CONTEXT_KEY, storyUploadProvider);
  provideChatFileUpload(storyFileUpload);

  const queryClient = new QueryClient();

  const interaction = provideChatInteraction({
    teamId: () => team.id,
    teamSlug: () => team.slug,
    onOpenConversation: (postId) => onopenconversation?.(postId),
  });

  const focus = untrack(() => initialFocus);
  if (focus !== null) interaction.focus([focus], "tag");

  const replyingTo = untrack(() => initialReply);
  if (replyingTo !== null) interaction.reply(replyingTo);
</script>

<svelte:window onkeydown={dismissOnEscape ? interaction.dismissOnEscape : undefined} />

<QueryClientProvider client={queryClient}>
  <PrimitiveStoryFrame {theme} {width} class={className}>
    <StagedUploaderProvider>{@render children()}</StagedUploaderProvider>
  </PrimitiveStoryFrame>
  <Toaster />
</QueryClientProvider>
