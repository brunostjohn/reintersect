<script lang="ts">
  import type { DiscordJoinInfo, DiscordJoinSignInProblem } from "./types";
  import CircleAlert from "@lucide/svelte/icons/circle-alert";
  import { signInProblemLine } from "./joinCopy";

  interface Props {
    problem: DiscordJoinSignInProblem;
    invite: DiscordJoinInfo;
  }

  const { problem, invite }: Props = $props();
</script>

<div
  role="alert"
  class="flex gap-2.5 rounded-lg border border-border/70 bg-muted/40 px-3 py-2.5 text-left text-[13px] leading-5"
>
  <CircleAlert class="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
  <p class="min-w-0 text-pretty">{signInProblemLine(problem, invite)}</p>
</div>
