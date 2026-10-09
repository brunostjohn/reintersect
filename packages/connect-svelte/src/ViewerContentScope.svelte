<script lang="ts">
  import type { Snippet } from "svelte";
  import type { ViewCircle, ViewerResourceSource } from "./types";
  import { provideContentHydration } from "@reintersect/tiptap-svelte/adapters";
  import * as Tooltip from "@reintersect/ui/components/Tooltip";
  import { setIsPhoneContext } from "@reintersect/ui/isMobile";
  import { provideServerFaces } from "@reintersect/ui/serverFaces";
  import { provideViewerContent } from "./viewerContentStore.svelte";

  interface Props {
    backendUrl: string;
    resources: ReadonlyArray<ViewerResourceSource>;
    homeHref: string;
    circle?: ViewCircle;
    navigate: (path: string) => Promise<void>;
    onError?: (error: unknown) => void;
    children: Snippet;
  }

  const { backendUrl, resources, homeHref, circle, navigate, onError, children }: Props = $props();

  setIsPhoneContext();
  provideContentHydration();
  provideServerFaces();
  provideViewerContent({
    backendUrl: () => backendUrl,
    circle: () => circle,
    homeHref: () => homeHref,
    sources: () => resources,
    navigate: (path) => navigate(path),
    onError: (error) => onError?.(error),
  });
</script>

<Tooltip.Provider> {@render children()} </Tooltip.Provider>
