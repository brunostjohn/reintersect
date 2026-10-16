<script module lang="ts">
  import type { Component } from "svelte";
  import type { AppInvocationNotice } from "./types";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import Info from "@lucide/svelte/icons/info";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import { m } from "@reintersect/copy/messages";

  const TONES = {
    neutral: { icon: Info, class: "text-muted-foreground", label: undefined },
    info: { icon: Info, class: "text-info", label: m.integration_blocks_data_tone_info },
    success: {
      icon: CircleCheck,
      class: "text-success",
      label: m.integration_blocks_data_tone_success,
    },
    warning: {
      icon: TriangleAlert,
      class: "text-warning",
      label: m.integration_blocks_data_tone_warning,
    },
    danger: {
      icon: CircleAlert,
      class: "text-destructive",
      label: m.integration_blocks_data_tone_danger,
    },
  } as const satisfies {
    readonly [Tone in AppInvocationNotice["tone"]]: {
      icon: Component<{ class?: string }>;
      class: string;
      label: (() => string) | undefined;
    };
  };
</script>

<script lang="ts">
  import { cn } from "@reintersect/ui";

  interface Props {
    notice: AppInvocationNotice;
    class?: string;
  }

  const { notice, class: className }: Props = $props();

  const tone = $derived(TONES[notice.tone]);
</script>

<p
  class={cn("flex min-w-0 items-start gap-2 text-[13px] leading-5 text-foreground", className)}
  data-app-invocation-notice={notice.tone}
>
  <span class={cn("flex h-5 shrink-0 items-center", tone.class)}>
    <tone.icon class="size-3.5" aria-hidden="true" />
  </span>
  {#if tone.label}
    <span class="sr-only">{tone.label()}</span>
  {/if}
  <span class="min-w-0 flex-1 break-words">{notice.text}</span>
</p>
