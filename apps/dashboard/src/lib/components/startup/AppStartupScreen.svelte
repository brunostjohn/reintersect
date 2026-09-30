<script lang="ts">
  import type { Snippet } from "svelte";
  import { m } from "@reintersect/copy/messages";
  import { prefersReducedMotion } from "svelte/motion";
  import { fade } from "svelte/transition";
  import AuthCheckLoading from "$lib/components/authGuard/AuthCheckLoading.svelte";

  interface Props {
    pending: boolean;
    children?: Snippet;
  }

  const { pending, children }: Props = $props();
</script>

<div class="contents" inert={pending} aria-busy={pending}>
  {@render children?.()}
</div>
{#if pending}
  <div
    data-testid="app-startup"
    class="fixed inset-0 z-[100] flex items-center justify-center bg-[linear-gradient(hsl(var(--background)),hsl(var(--background)))]"
    role="status"
    aria-label={m.common_status_loading()}
    out:fade={{ duration: prefersReducedMotion.current ? 0 : 150 }}
  >
    <AuthCheckLoading class="min-h-full !bg-transparent" delay={0} />
  </div>
{/if}
