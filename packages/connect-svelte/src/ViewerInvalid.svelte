<script lang="ts">
  import Link2Off from "@lucide/svelte/icons/link-2-off";
  import { m } from "@reintersect/copy/messages";
</script>

<section
  class="flex flex-col items-center gap-3 py-12 text-center sm:py-16"
  data-testid="connect-viewer-invalid"
>
  <span class="flex size-10 items-center justify-center rounded-full bg-muted" aria-hidden="true">
    <Link2Off class="size-4 text-muted-foreground" />
  </span>
  <h1 class="max-w-sm text-balance text-lg font-semibold tracking-tight">
    {m.connect_viewer_invalid()}
  </h1>
  <p class="max-w-sm text-pretty text-sm text-muted-foreground">
    {m.connect_viewer_invalid_hint()}
  </p>
</section>
