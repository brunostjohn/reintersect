<script lang="ts">
  import type SquareTerminal from "@lucide/svelte/icons/square-terminal";
  import type { Attachment } from "svelte/attachments";
  import type { CliHeaderTone } from "./types";
  import { cn } from "@reintersect/ui";

  interface Props {
    icon: typeof SquareTerminal;
    title: string;
    body: string;
    tone?: CliHeaderTone;
    takesFocus?: boolean;
  }

  const { icon: Icon, title, body, tone = "neutral", takesFocus = true }: Props = $props();

  const TONE_CLASSES = {
    neutral: "text-muted-foreground",
    warning: "text-warning",
    success: "text-success",
  } as const satisfies Record<CliHeaderTone, string>;

  const focusHeading: Attachment<HTMLElement> = (node) => {
    node.focus({ preventScroll: true });
  };
</script>

<header class="flex flex-col items-start gap-5">
  <div
    class={cn(
      "flex size-10 items-center justify-center rounded-xl border bg-muted/50",
      TONE_CLASSES[tone],
    )}
  >
    <Icon class="size-5" aria-hidden="true" />
  </div>
  <div class="flex flex-col gap-2">
    <h1
      tabindex="-1"
      class="text-balance text-2xl font-semibold leading-tight tracking-tight outline-none"
      {@attach takesFocus ? focusHeading : undefined}
    >
      {title}
    </h1>
    <p class="max-w-prose text-pretty text-sm text-muted-foreground">{body}</p>
  </div>
</header>
