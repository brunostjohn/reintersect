<script lang="ts">
  import type { Snippet } from "svelte";
  import type { JoinInviteParties } from "./types";
  import Link2Off from "@lucide/svelte/icons/link-2-off";
  import InviteSentence from "./InviteSentence.svelte";

  interface Props {
    title: string;
    body: string;
    parties?: JoinInviteParties | undefined;
    action?: Snippet | undefined;
  }

  const { title, body, parties, action }: Props = $props();
</script>

<section class="flex flex-col items-start gap-5" data-testid="connect-join-invalid">
  <span class="flex size-10 items-center justify-center rounded-full bg-muted">
    <Link2Off class="size-4 text-muted-foreground" aria-hidden="true" />
  </span>
  <div class="flex max-w-xl flex-col gap-2">
    <h1 class="text-balance text-lg font-semibold tracking-tight">{title}</h1>
    <div class="text-pretty break-words text-sm leading-relaxed text-muted-foreground">
      {#if parties}
        <InviteSentence sentence={body} {parties} nameClass="font-medium text-foreground" />
      {:else}
        {body}
      {/if}
    </div>
  </div>
  {@render action?.()}
</section>
