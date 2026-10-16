<script lang="ts">
  import type SquareTerminal from "@lucide/svelte/icons/square-terminal";
  import type { Snippet } from "svelte";
  import type { CliHeaderTone } from "./types";
  import CliHeader from "./CliHeader.svelte";

  interface Props {
    icon: typeof SquareTerminal;
    title: string;
    body: string;
    tone?: CliHeaderTone;
    alert?: boolean;
    children: Snippet;
  }

  const { icon, title, body, tone, alert = false, children }: Props = $props();
</script>

<section class="flex flex-col items-start gap-6" role={alert ? "alert" : undefined}>
  <CliHeader {icon} {title} {body} {tone} />
  <div class="flex flex-wrap items-center gap-2">{@render children()}</div>
</section>
