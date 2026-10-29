<script lang="ts">
  import type { Snippet } from "svelte";
  import { setStoryEditorAdapter } from "@reintersect/tiptap-svelte";
  import { setIsPhoneContext, Toaster, Tooltip } from "@reintersect/ui";
  import { setContext, untrack } from "svelte";
  import { setStoryZero } from "$lib/components/agents/storyZero";
  import { AUTH_CTX_KEY } from "$lib/components/authGuard/context";
  import { STORY_ZERO_SESSION } from "$lib/components/zero/storyZero";
  import { documentStoryAdapter, documentStoryViews } from "./storyDocumentStoryZero";

  interface Props {
    runs?: ReadonlyArray<unknown>;
    reactions?: ReadonlyArray<unknown>;
    children: Snippet;
  }

  const { runs = [], reactions = [], children }: Props = $props();

  setIsPhoneContext();
  setContext(AUTH_CTX_KEY, {
    ...STORY_ZERO_SESSION,
    featurebaseHash: undefined,
    featurebaseToken: undefined,
    intercomHash: undefined,
    intercomToken: undefined,
    meilisearchToken: undefined,
    usesPublicEmailDomain: false,
    activeSubscription: undefined,
    subscriptions: [],
  });
  setStoryEditorAdapter(documentStoryAdapter);
  setStoryZero(documentStoryViews(untrack(() => ({ runs, reactions }))), async () => undefined);
</script>

<Tooltip.Provider delayDuration={700}>
  <div class="min-h-dvh bg-background px-6 pb-8 pt-16 text-foreground">
    <div class="mx-auto max-w-2xl">
      {@render children()}
    </div>
  </div>
</Tooltip.Provider>
<Toaster />
