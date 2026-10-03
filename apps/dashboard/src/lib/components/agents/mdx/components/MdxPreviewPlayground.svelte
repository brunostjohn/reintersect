<script module lang="ts">
  export const PREVIEW_URL = "https://3000-main-acme-clx123abc456.previews.reintersect.com";
  export const LONG_PREVIEW_URL =
    "https://5173-feature-rename-the-billing-dashboard-again-acme-clx123abc456.previews.reintersect.com/settings/billing?tab=invoices";

  const PREVIEW_HOSTNAMES = [new URL(PREVIEW_URL).hostname, new URL(LONG_PREVIEW_URL).hostname];
</script>

<script lang="ts">
  import type { Snippet } from "svelte";
  import { setPreviewConversationContext } from "$lib/components/agents/mdx";
  import { providePreviewNavigator } from "$lib/components/agents/panel/browser/previewNavigation";
  import { COMPLETE, ERRORED, setStoryZero, UNKNOWN } from "$lib/components/agents/storyZero";

  type StoryPreviewState =
    | "loading"
    | "error"
    | "empty"
    | "active"
    | "waiting"
    | "idle"
    | "expired";

  interface Props {
    children: Snippet;
    state?: StoryPreviewState;
    opensInPanel?: boolean;
  }

  const STORY_CONVERSATION_ID = "conversation-story";

  const ROW_STATES = {
    active: { preview: "Active", sandbox: "Running" },
    expired: { preview: "Active", sandbox: "Expired" },
    idle: { preview: "Stopped", sandbox: "Running" },
    waiting: { preview: "WaitingForServer", sandbox: "Running" },
  } as const;

  const { children, state = "active", opensInPanel = false }: Props = $props();

  const previewView = () => {
    if (state === "loading") return { current: [], details: UNKNOWN };
    if (state === "error") return { current: [], details: ERRORED };
    if (state === "empty") return { current: [], details: COMPLETE };

    const row = ROW_STATES[state];

    return {
      current: PREVIEW_HOSTNAMES.map((hostname, index) => ({
        id: `preview-story-${index}`,
        sandboxId: "sandbox-story",
        hostname,
        name: `Preview ${index + 1}`,
        port: 3000 + index,
        protocol: "https",
        state: row.preview,
        sandbox: { id: "sandbox-story", state: row.sandbox },
      })),
      details: COMPLETE,
    };
  };

  setStoryZero(() => previewView());

  setPreviewConversationContext(() => STORY_CONVERSATION_ID);
  providePreviewNavigator({
    get available() {
      return opensInPanel;
    },
    canOpen: () => opensInPanel,
    open: () => opensInPanel,
  });
</script>

<main class="bg-background text-foreground min-h-screen px-5 py-8 sm:px-8">
  {@render children()}
</main>
