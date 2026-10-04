<script lang="ts">
  import { setIsPhoneContext } from "@reintersect/ui/isMobile";
  import { untrack } from "svelte";
  import { useHydratedIsPhone } from "#svelte/hydratedIsPhone.svelte.ts";
  import { deadlineLabel } from "#svelte/nodes/poll/deadline.ts";
  import { provideContentHydration, useContentHydration } from "./contentHydration.svelte.ts";

  interface Props {
    gated: boolean;
    at: number;
  }

  const { gated, at }: Props = $props();

  setIsPhoneContext();
  if (untrack(() => gated)) provideContentHydration();

  const hydration = useContentHydration();
  const isPhone = useHydratedIsPhone();
</script>

<span data-testid="layout">{isPhone.current ? "phone" : "desktop"}</span>
<span data-testid="deadline">{deadlineLabel(at, hydration.current)}</span>
