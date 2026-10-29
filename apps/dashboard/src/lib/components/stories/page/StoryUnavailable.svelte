<script lang="ts">
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { resolve } from "$app/paths";
</script>

<div
  class="flex flex-col items-center gap-1 px-6 py-24 text-center"
  role="status"
  data-story-unavailable=""
>
  <p class="text-sm font-medium text-foreground">{m.stories_page_unavailable()}</p>
  <p class="max-w-[38ch] text-balance text-[13px] leading-5 text-muted-foreground">
    {m.stories_page_unavailable_body()}
  </p>
  <Button href={resolve("/(app)/stories")} variant="ghost" size="sm" class="mt-3 h-8">
    {m.stories_page_back()}
  </Button>
</div>
