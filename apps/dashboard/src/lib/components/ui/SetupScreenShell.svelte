<script lang="ts">
  import { cn } from "@reintersect/ui";
  import type { Snippet } from "svelte";

  import LogoWithText from "../LogoWithText.svelte";

  interface Props {
    children: Snippet;
  }

  const { children }: Props = $props();
</script>

<div class={cn("flex h-full min-h-screen flex-col items-center justify-center")}>
  <div class="min-w-screen flex h-full w-full flex-row drag">
    <div
      class="flex h-full w-1/2 flex-col items-start self-center bg-brand-600 p-8 font-medium desktop:drag"
    >
      <LogoWithText class="h-8" />
      <!-- <p class="mt-auto text-6xl font-semibold text-white">Post your ideas into reality.</p> -->
      <p class="mt-auto text-6xl font-semibold text-white">
        Let's get ship <i>done</i>.
      </p>
    </div>
    <div class="flex w-1/2 items-center justify-center bg-background desktop:no-drag">
      {@render children()}
    </div>
  </div>
</div>
