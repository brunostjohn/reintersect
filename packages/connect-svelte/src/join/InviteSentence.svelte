<script lang="ts">
  import type { JoinInviteParties } from "./types";
  import FacehashAvatar from "@reintersect/ui/components/FacehashAvatar";
  import ConnectPeerLogo from "#ConnectPeerLogo.svelte";
  import { inviteSentenceParts, splitLeadWord } from "./inviteSentence";

  interface Props {
    sentence: string;
    parties: JoinInviteParties;
    nameClass?: string;
  }

  const { sentence, parties, nameClass }: Props = $props();

  const parts = $derived(inviteSentenceParts(sentence));
  const inviter = $derived(
    parties.invitedBy && { ...parties.invitedBy, ...splitLeadWord(parties.invitedBy.name) },
  );
  const workspace = $derived(splitLeadWord(parties.hostWorkspaceName));
</script>

{#each parts as part, index (index)}
  {#if part.kind === "text"}
    {part.text}
  {:else if part.kind === "inviter" && inviter}
    <span class={nameClass}>
      <span class="whitespace-nowrap">
        <span aria-hidden="true">
          <FacehashAvatar
            id={inviter.id}
            name={inviter.name}
            imageUrl={inviter.avatarUrl}
            sizes="32px"
            class="inline-flex size-[1.2em] -translate-y-[0.05em] align-middle"
          />
        </span>
        {inviter.lead}
      </span>{inviter.rest}
    </span>
  {:else if part.kind === "workspace"}
    <span class={nameClass}>
      <span class="whitespace-nowrap">
        <span aria-hidden="true">
          <ConnectPeerLogo
            id={parties.connectionId}
            organizationId={parties.hostOrganizationId}
            name={parties.hostWorkspaceName}
            avatarUrl={parties.hostWorkspaceLogoUrl}
            class="inline-flex size-[1.2em] -translate-y-[0.05em] align-middle"
            fallbackClass="text-[0.45em]"
          />
        </span>
        {workspace.lead}
      </span>{workspace.rest}
    </span>
  {/if}
{/each}
