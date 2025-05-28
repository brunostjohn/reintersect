<script lang="ts">
  import { cn } from "@reintersect/ui";
  import type { Snippet } from "svelte";

  import LogoWithText from "../LogoWithText.svelte";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();
</script>

<div
  class={cn(
    "flex h-full min-h-screen flex-col items-center justify-center",
    globalThis.RE_IN_DESKTOP_ENV ? "" : "bg-muted"
  )}
>
  <div class="min-w-screen flex h-full w-full flex-row">
    <div class="bg-brand-600 flex h-full w-1/2 flex-col items-start self-center p-8 font-medium">
      <LogoWithText class="h-8" />
      <!-- <p class="mt-auto text-6xl font-semibold text-white">Post your ideas into reality.</p> -->
      <p class="mt-auto text-6xl font-semibold text-white">
        Let's get ship <i>done</i>.
      </p>
    </div>
    <div class="bg-background flex w-1/2 items-center justify-center">
      {@render children()}
    </div>
  </div>
</div>
