<script lang="ts">
  import type { StoryTheme } from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { AppsRPC } from "@reintersect/backend/client";
  import { Effect } from "effect";
  import { onDestroy } from "svelte";
  import PrimitiveStoryFrame from "$lib/components/circleChat/primitives/PrimitiveStoryFrame.svelte";
  import { installFakeBackend } from "$lib/story/fakeBackend";
  import { Pace } from "$lib/story/fakeBackend/pace.svelte";
  import { rpcRoute } from "$lib/story/fakeBackend/rpcFraming";
  import AppsStoryProvider from "./AppsStoryProvider.svelte";
  import CreateAppDialog from "./CreateAppDialog.svelte";

  interface Props {
    theme: StoryTheme;
  }

  const { theme }: Props = $props();

  const pace = new Pace("instant");

  const uninstall = installFakeBackend({
    pace,
    rpc: { "/rpc/apps": rpcRoute(AppsRPC)({ CreateApp: () => Effect.never }) },
    http: [],
    uploads: { pace, origin: "https://storybook.invalid/uploads", complete: () => undefined },
    openTab: () => undefined,
  });

  onDestroy(() => {
    uninstall();
    pace.clear();
  });
</script>

<AppsStoryProvider apps={[]}>
  <PrimitiveStoryFrame {theme} class="items-start">
    <CreateAppDialog />
  </PrimitiveStoryFrame>
</AppsStoryProvider>
