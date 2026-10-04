<script lang="ts">
  import type { JoinPath } from "./types";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import Button from "@reintersect/ui/components/Button";
  import SlackGlyph from "#SlackGlyph.svelte";

  interface Props {
    paths: ReadonlyArray<JoinPath>;
    reintersectHref: string;
    slackPending?: boolean;
    onaddtoslack: () => void;
  }

  const { paths, reintersectHref, slackPending = false, onaddtoslack }: Props = $props();

  const offersSlack = $derived(paths.includes("slack"));
  const offersReintersect = $derived(paths.includes("reintersect"));
</script>

<div class="flex flex-col gap-4">
  <div class="flex flex-col gap-3 sm:flex-row">
    {#if offersSlack}
      <Button
        class="bg-brand-600 text-white hover:bg-brand-700 disabled:bg-brand-600/60 disabled:text-white/80"
        disabled={slackPending}
        onclick={onaddtoslack}
        data-testid="connect-join-add-to-slack"
      >
        {#if slackPending}
          <LoaderCircle class="animate-spin" aria-hidden="true" />
          {m.connect_join_opening_slack()}
        {:else}
          <SlackGlyph />
          {m.connect_join_add_to_slack()}
        {/if}
      </Button>
    {/if}
    {#if offersReintersect}
      <Button variant="outline" href={reintersectHref} data-testid="connect-join-use-reintersect">
        {m.connect_join_use_reintersect()}
      </Button>
    {/if}
  </div>
  {#if offersSlack}
    <div class="flex flex-col gap-1">
      <p class="text-[13px] font-medium">{m.connect_join_footer()}</p>
      <p class="text-xs text-muted-foreground">{m.connect_join_admin_approval()}</p>
    </div>
  {/if}
</div>
