<script lang="ts">
  import type { AppRuntimeWarning } from "./types";
  import CloudAlert from "@lucide/svelte/icons/cloud-alert";
  import { m } from "@reintersect/copy/messages";
  import { RUNTIME_WARNING_LINES } from "./appLabels";

  interface Props {
    warning: AppRuntimeWarning;
  }

  const { warning }: Props = $props();
</script>

<div
  class="flex items-start gap-3 rounded-xl border border-muted-foreground/20 bg-muted/40 px-4 py-3"
  role="status"
>
  <span class="flex h-[1lh] shrink-0 items-center text-sm">
    <CloudAlert class="size-4 text-muted-foreground" aria-hidden="true" />
  </span>
  <div class="min-w-0">
    <p class="text-sm font-medium">{m.apps_runtime_warning_title()}</p>
    <p class="mt-px text-[13px] text-muted-foreground">{RUNTIME_WARNING_LINES[warning]()}</p>
  </div>
</div>
