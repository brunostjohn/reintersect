<script lang="ts">
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import { m } from "@reintersect/copy/messages";
</script>

<div
  class="flex items-center gap-3 rounded-xl border border-muted-foreground/20 px-4 py-4 @sm:px-5"
  role="alert"
>
  <CircleAlert class="size-4 shrink-0 text-destructive" />
  <p class="text-[13px] text-muted-foreground">{m.public_links_settings_load_failed()}</p>
</div>
