<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { Sidebar } from "@reintersect/ui";
  import { QueryClient, QueryClientProvider } from "@tanstack/svelte-query";
  import { setContext } from "svelte";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { ZERO_CONTEXT_KEY } from "$lib/components/zero";
  import OrgPickerHeader from "./OrgPickerHeader.svelte";

  interface Props {
    workspaceName?: string;
    state?: "populated" | "loading" | "error" | "empty";
    logos?: boolean;
    theme?: StoryTheme;
  }

  const props: Props = $props();
  const state = $derived(props.state ?? "populated");
  const logos = $derived(props.logos ?? false);
  const SESSION = { memberId: "member-story", orgId: "org-story", userId: "user-story" };
  const queryClient = new QueryClient();

  const organization = $derived({
    id: SESSION.orgId,
    name: props.workspaceName ?? "Acme workspace",
    logo: logos ? "storybook/logos/acme.png" : null,
    imageTransformedAt: logos ? 1_756_000_000_000 : null,
  });
  const organizations = $derived([
    {
      ...organization,
      members: { createdAt: 2, notifications: [] },
    },
    {
      id: "org-other",
      name: "Other workspace",
      logo: logos ? "storybook/logos/other.png" : null,
      imageTransformedAt: null,
      members: { createdAt: 1, notifications: [{}] },
    },
  ]);

  const stateDetails = () => {
    if (state === "loading") return { type: "unknown" as const };
    if (state === "error") return { type: "error" as const, error: { message: "Unavailable" } };

    return { type: "complete" as const };
  };

  setContext(ZERO_CONTEXT_KEY, {
    clientID: "storybook",
    context: SESSION,
    current: {
      preload: () => ({ complete: Promise.resolve(), cleanup: () => undefined }),
    },
    destroyView: () => undefined,
    // biome-ignore lint/complexity/useMaxParams: matches the Zero materialize boundary
    materialize: (
      _query: unknown,
      _refetch: () => void,
      _options: unknown,
      _args: unknown,
      queryName: string | undefined,
    ) => ({
      get current() {
        if (state === "loading" || state === "error") return undefined;
        if (state === "empty") return queryName === "orgs.current" ? undefined : [];
        return queryName === "orgs.current" ? organization : organizations;
      },
      details: stateDetails(),
      destroy: () => undefined,
      updateTTL: () => undefined,
    }),
  });
</script>

<QueryClientProvider client={queryClient}>
  <PrimitiveStoryFrame theme={props.theme} width="narrow" class="w-72 border-0 p-0">
    <Sidebar.Provider class="min-h-72 w-72 bg-background text-foreground">
      <OrgPickerHeader />
    </Sidebar.Provider>
  </PrimitiveStoryFrame>
</QueryClientProvider>
