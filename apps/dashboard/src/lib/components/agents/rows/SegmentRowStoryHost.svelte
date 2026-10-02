<script lang="ts">
  import type { Snippet } from "svelte";
  import { setIsPhoneContext, Tooltip } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext, untrack } from "svelte";
  import {
    provideConversationDisclosure,
    provideDisclosureScope,
    useDisclosure,
  } from "$lib/components/agents/disclosure";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import { STORY_CONVERSATION_ID, STORY_MESSAGE_ID } from "./segmentRowStoryFixtures";

  interface StoryQueryView {
    current: unknown;
    details: unknown;
  }

  type StoryViewFor = (queryName: string | undefined, args: unknown) => StoryQueryView | undefined;

  interface Props {
    children: Snippet;
    views?: Readonly<Record<string, StoryQueryView>>;
    viewFor?: StoryViewFor;
    openChainAnchor?: number;
  }

  const { children, views = {}, viewFor: sceneViewFor, openChainAnchor }: Props = $props();

  const STORY_SESSION = {
    memberId: "member-story",
    orgId: "organization-story",
    userId: "user-story",
  };
  const IDLE_VIEW = { current: undefined, details: { type: "unknown" } };

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: Number.POSITIVE_INFINITY } },
  });

  const viewFor = (queryName: string | undefined, args: unknown) =>
    sceneViewFor?.(queryName, args) ?? views[queryName ?? ""] ?? IDLE_VIEW;

  setIsPhoneContext();
  setContext(AUTH_CTX_KEY, STORY_SESSION);
  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: STORY_SESSION,
    current: {
      preload: () => ({ cleanup: () => undefined, complete: new Promise<void>(() => undefined) }),
    },
    destroyView: () => undefined,
    // biome-ignore lint/complexity/useMaxParams: needs to match the internals
    materialize: (
      _query: unknown,
      _refetch: () => void,
      _options: unknown,
      args: unknown,
      queryName: string | undefined,
    ) => ({
      get current() {
        return viewFor(queryName, args).current;
      },
      get details() {
        return viewFor(queryName, args).details;
      },
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });

  const disclosureId = `${STORY_CONVERSATION_ID}-${crypto.randomUUID()}`;

  provideConversationDisclosure(() => disclosureId);

  const seededAnchor = untrack(() => openChainAnchor);

  provideDisclosureScope(() => `${STORY_MESSAGE_ID}:${seededAnchor}`);

  const seededChain = useDisclosure(() => (seededAnchor === undefined ? undefined : "chain"));

  if (seededAnchor !== undefined) seededChain.set(true);
</script>

<QueryClientProvider client={queryClient}>
  <Tooltip.Provider delayDuration={0}>
    <main class="min-h-[16rem] bg-background py-10 text-foreground">
      {@render children()}
    </main>
  </Tooltip.Provider>
</QueryClientProvider>
