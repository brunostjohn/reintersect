<script lang="ts">
  import type { AuthContext } from "$lib/components/authGuard/types";
  import type { ComposerStoryModel } from "$lib/components/circleChat/composer/composerStoryFixtures";
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import {
    setCustomEmojiAdapter,
    setMentionAdapter,
    UPLOAD_PROVIDER_CONTEXT_KEY,
  } from "@reintersect/tiptap-svelte";
  import { Toaster } from "@reintersect/ui";
  import { QueryClient, setQueryClientContext } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import { COMPLETE, setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { createDmChatSurface } from "$lib/components/chatSurface/dmSurface.svelte";
  import { provideStagedUploader } from "$lib/components/chatSurface/staged/stagedUploader.svelte";
  import { provideChatInteraction } from "$lib/components/circleChat/chat/chatInteraction.svelte";
  import { setStoryTypingContext } from "$lib/components/circleChat/chat/storyComposerContexts";
  import { provideChatFileUpload } from "$lib/components/circleChat/composer/chatFileUpload";
  import {
    COMPOSER_STORY_MODEL_PROVIDERS,
    storyFileUpload,
    storyMentionAdapter,
    storyUploadProvider,
  } from "$lib/components/circleChat/composer/composerStoryFixtures";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { makeStoryCustomEmojiStore } from "$lib/customEmoji/storyCustomEmoji";
  import { setSendKeyPreferencesContext } from "$lib/preferences/context";
  import { setActiveCircleContext } from "$lib/stores/activeCircle.svelte";
  import { setIdleContext } from "$lib/stores/idle.svelte";
  import DmChatComposer from "./DmChatComposer.svelte";
  import { DM_STORY_PARTNER, DM_STORY_VIEWER } from "./dmStoryFixtures";

  interface Props {
    model?: ComposerStoryModel;
    noteToSelf?: boolean;
    theme?: StoryTheme;
  }

  const { model = "ready", noteToSelf = false, theme }: Props = $props();

  const SESSION = {
    memberId: DM_STORY_VIEWER.id,
    orgId: "organization-story",
    userId: "user-dm-composer-story",
  };
  const AUTH_CONTEXT: AuthContext = {
    ...SESSION,
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  };

  const partner = untrack(() => (noteToSelf ? DM_STORY_VIEWER : DM_STORY_PARTNER));
  const modelProviders = COMPOSER_STORY_MODEL_PROVIDERS[untrack(() => model)];

  localStorage.removeItem(`drafts::${SESSION.orgId}::${SESSION.memberId}::message::${partner.id}`);

  setQueryClientContext(new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  setContext(AUTH_CTX_KEY, AUTH_CONTEXT);
  setStoryZero(
    (queryName) => ({
      current: queryName === "ai.modelProviders" ? modelProviders : undefined,
      details: COMPLETE,
    }),
    () => Promise.resolve(),
    SESSION,
  );
  setSendKeyPreferencesContext(SESSION.userId);
  setIdleContext();
  setActiveCircleContext();
  setStoryTypingContext();
  setContext(UPLOAD_PROVIDER_CONTEXT_KEY, storyUploadProvider);
  provideChatFileUpload(storyFileUpload);
  provideStagedUploader();
  setMentionAdapter(storyMentionAdapter);
  setCustomEmojiAdapter(makeStoryCustomEmojiStore(() => ({ circles: [] })));
  provideChatInteraction({
    surface: createDmChatSurface({
      partnerId: () => partner.id,
      writable: () => true,
      extras: () => true,
    }),
  });
</script>

<PrimitiveStoryFrame {theme}>
  <div class="flex min-h-[70dvh] flex-col justify-end rounded-xl border border-border/70">
    <DmChatComposer partnerId={partner.id} partnerName={partner.user.firstName} />
  </div>
  <Toaster />
</PrimitiveStoryFrame>
