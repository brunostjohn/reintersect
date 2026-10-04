<script lang="ts">
  import type { PartnerChannel } from "$lib/components/slackImport/partners/types";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import { m } from "@reintersect/copy/messages";
  import { Checkbox } from "@reintersect/ui";
  import { channelLabel } from "$lib/components/slackImport/format";
  import PartnerLogo from "$lib/components/slackImport/partners/PartnerLogo.svelte";
  import { partnerName } from "$lib/components/slackImport/partners/partnerCopy";
  import { previewParts } from "./partnerInvites";

  interface Props {
    invites: readonly PartnerChannel[];
    workspace: string;
    skipped: ReadonlySet<string>;
    locked?: boolean;
    onToggle: (id: string, checked: boolean) => void;
  }

  const { invites, workspace, skipped, locked = false, onToggle }: Props = $props();

  const baseId = $props.id();

  const link = m.slack_import_announce_partner_link();
  const parts = $derived(
    previewParts(m.connect_import_partner_invite_message({ workspace, link }), link),
  );
</script>

{#snippet identity(invite: PartnerChannel, channel: string)}
  <span class="truncate font-medium">{channel}</span>
  <span class="min-w-0 truncate text-xs text-muted-foreground">{partnerName(invite.partner)}</span>
{/snippet}

<section
  class="flex flex-col gap-4 rounded-xl border border-border/70 px-4 py-4 sm:px-5"
  aria-labelledby={`${baseId}-heading`}
>
  <div class="flex flex-col gap-0.5">
    <h3 id={`${baseId}-heading`} class="text-[13px] font-medium">
      {m.slack_import_announce_partners_label()}
    </h3>
    <p class="text-pretty text-xs text-muted-foreground">
      {m.slack_import_announce_partners_hint()}
    </p>
  </div>

  <ul class="flex flex-col gap-2.5">
    {#each invites as invite (invite.id)}
      {@const checkboxId = `${baseId}-${invite.id}`}
      {@const channel = channelLabel(invite.name)}
      <li class="flex min-h-6 items-center gap-3 text-[13px]" data-partner-invite={invite.id}>
        {#if invite.invitePostedAt === null}
          <Checkbox
            id={checkboxId}
            checked={!skipped.has(invite.id)}
            disabled={locked}
            aria-label={m.slack_import_announce_partner_toggle({ channel })}
            onCheckedChange={(checked) => onToggle(invite.id, checked)}
          />
        {:else}
          <CircleCheck
            class="size-4 shrink-0 text-green-600 dark:text-green-400"
            aria-hidden="true"
          />
        {/if}

        <PartnerLogo partner={invite.partner} class="size-6" />

        {#if invite.invitePostedAt === null}
          <!-- biome-ignore lint/a11y/noLabelWithoutControl: the identity snippet renders the channel and partner as the label text -->
          <label for={checkboxId} class="flex min-w-0 flex-1 items-baseline gap-2">
            {@render identity(invite, channel)}
          </label>
        {:else}
          <span class="flex min-w-0 flex-1 items-baseline gap-2">
            {@render identity(invite, channel)}
          </span>
          <span class="shrink-0 text-xs text-muted-foreground">
            {m.slack_import_announce_partner_posted()}
          </span>
        {/if}
      </li>
    {/each}
  </ul>

  <figure class="flex flex-col gap-1.5">
    <figcaption class="text-[13px] font-medium">
      {m.slack_import_announce_message_label()}
    </figcaption>
    <!-- biome-ignore format: whitespace between the preview parts renders as visible spaces -->
    <p class="text-pretty rounded-md bg-muted/50 px-3 py-2.5 text-[13px] leading-5 text-muted-foreground" data-invite-preview>{#each parts as part, index (index)}{#if part.kind === "link"}<span class="font-medium text-foreground underline decoration-dotted underline-offset-4">{part.text}</span>{:else}{part.text}{/if}{/each}</p>
  </figure>
</section>
