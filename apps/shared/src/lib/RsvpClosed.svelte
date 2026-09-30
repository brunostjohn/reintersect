<script lang="ts">
  import type { RsvpClosedReason } from "$lib/rsvp";
  import { m } from "@reintersect/copy/messages";
  import Button from "@reintersect/ui/components/Button";

  interface Props {
    reason: RsvpClosedReason;
    inviterName: string;
    joinUrl: string;
  }

  const { reason, inviterName, joinUrl }: Props = $props();

  const copy = $derived.by(() => {
    if (reason === "live") {
      return { title: m.calls_rsvp_live_title(), hint: m.calls_rsvp_live_hint() };
    }
    if (reason === "ended") return { title: m.calls_rsvp_ended_title(), hint: null };

    return {
      title: m.calls_rsvp_cancelled_title(),
      hint: m.calls_rsvp_cancelled_hint({ name: inviterName }),
    };
  });
</script>

<section class="mt-10 flex flex-col items-start border-t border-border/70 pt-8 sm:mt-12">
  <h2 class="text-xl font-semibold tracking-[-0.01em] text-foreground">{copy.title}</h2>
  {#if copy.hint !== null}
    <p class="mt-2 text-base text-muted-foreground [text-wrap:pretty]">{copy.hint}</p>
  {/if}
  {#if reason === "live"}
    <Button
      href={joinUrl}
      class="mt-6 h-12 w-full bg-brand-600 px-6 text-base text-white hover:bg-brand-700 sm:w-auto"
    >
      {m.calls_rsvp_join_now()}
    </Button>
  {/if}
</section>
