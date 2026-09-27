<script lang="ts">
  import { m } from "@reintersect/copy/messages";
</script>

<div class="flex size-full flex-col items-center justify-center gap-4 px-6 text-center">
  <svg
    aria-hidden="true"
    viewBox="0 0 88 64"
    class="h-16 w-[88px] text-muted-foreground"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
  >
    <rect x="1" y="1" width="72" height="50" rx="8" />
    <rect x="41" y="31" width="46" height="32" rx="6" class="fill-black" />
  </svg>
  <p class="text-[15px] font-medium leading-5 text-muted-foreground">
    {m.video_player_pip_placeholder()}
  </p>
</div>
