<script lang="ts">
  import Sticker from "@lucide/svelte/icons/sticker";
  import { m } from "@reintersect/copy/messages";
</script>

<div class="flex h-[400px] flex-col items-center justify-center gap-2">
  <Sticker class="size-10 text-muted-foreground" />
  <p class="max-w-sm text-center text-muted-foreground">
    {m.dms_person_not_found()}
  </p>
</div>
