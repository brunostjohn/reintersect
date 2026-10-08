<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { AlertDialog, Button, buttonVariants, Input, Skeleton, Switch } from "@reintersect/ui";
  import {
    ADMIN_NO_DOMAIN_LINE,
    adminDomainLine,
    autoJoinLabel,
    CLAIM_DOMAIN_LABEL,
    claimedDomainLine,
    DOMAIN_HEADING,
    DOMAIN_PREVIEW_FAILED_LINE,
    domainDescription,
    KEEP_DOMAIN_LABEL,
    RELEASE_DOMAIN_LABEL,
    RELEASE_LABEL,
    releaseConfirmBody,
    releaseConfirmTitle,
    TRY_AGAIN_LABEL,
  } from "./domainCopy";
  import { useWorkspaceDomain } from "./useWorkspaceDomain.svelte";

  const domain = useWorkspaceDomain();
</script>

{#if !domain.ready}
  <div class="border-t border-border/70 pt-6" role="status" aria-label={m.common_status_loading()}>
    <div class="space-y-3">
      <Skeleton class="h-5 w-32" />
      <Skeleton class="h-4 w-64" />
      <Skeleton class="h-10 w-full" />
    </div>
  </div>
{:else if domain.isAdmin}
  <section
    class="space-y-2 border-t border-border/70 pt-6"
    aria-labelledby="workspace-domain-heading"
  >
    <h2 id="workspace-domain-heading" class="text-sm font-medium">{DOMAIN_HEADING}</h2>
    <p class="text-sm text-muted-foreground">
      {domain.claimedDomain === null
        ? ADMIN_NO_DOMAIN_LINE
        : adminDomainLine({ domain: domain.claimedDomain, autoJoin: domain.autoJoinEnabled })}
    </p>
  </section>
{:else if domain.isOwner}
  <section
    class="space-y-5 border-t border-border/70 pt-6"
    aria-labelledby="workspace-domain-heading"
  >
    <div class="space-y-1.5">
      <h2 id="workspace-domain-heading" class="text-sm font-medium">{DOMAIN_HEADING}</h2>
      <p class="text-sm text-muted-foreground">{domainDescription(domain.workspaceName)}</p>
    </div>
    {#if domain.claimedDomain === null}
      <div class="space-y-5">
        <div class="space-y-2">
          <label class="block text-sm font-medium" for="workspace-email-domain">
            {m.settings_workspace_domain_field_label()}
          </label>
          <Input
            id="workspace-email-domain"
            autocomplete="off"
            spellcheck={false}
            placeholder="acme.com"
            disabled={domain.claiming}
            value={domain.input}
            oninput={(event) => domain.handleInput(event.currentTarget.value)}
          />
          {#if domain.reasonLine}
            <p class="text-sm text-muted-foreground">{domain.reasonLine}</p>
          {/if}
          {#if domain.previewFailed}
            <div class="flex items-center gap-3">
              <p class="text-sm text-muted-foreground">{DOMAIN_PREVIEW_FAILED_LINE}</p>
              <Button
                variant="ghost"
                size="sm"
                class="h-8 px-2 text-[13px]"
                onclick={() => domain.retryPreview()}
              >
                {TRY_AGAIN_LABEL}
              </Button>
            </div>
          {/if}
        </div>

        <div class="flex items-center justify-between gap-4">
          <label class="text-sm" for="workspace-domain-auto-join">
            {autoJoinLabel(domain.typedDomain)}
          </label>
          <Switch id="workspace-domain-auto-join" bind:checked={domain.autoJoin} />
        </div>

        <div class="flex items-center gap-3">
          <Button disabled={!domain.canClaim} onclick={domain.claim}>
            {#if domain.claiming}
              <LoaderCircle class="mr-2 size-4 animate-spin" />
            {/if}
            {CLAIM_DOMAIN_LABEL}
          </Button>
          {#if domain.previewing}
            <LoaderCircle class="size-4 animate-spin text-muted-foreground" />
          {/if}
        </div>

        {#if domain.claimFailure}
          <p class="text-sm text-destructive">{domain.claimFailure}</p>
        {/if}
      </div>
    {:else}
      <div class="space-y-5">
        <p class="text-sm">
          {claimedDomainLine({
            domain: domain.claimedDomain,
            autoJoin: domain.autoJoinEnabled,
          })}
        </p>

        <div class="flex items-center justify-between gap-4">
          <label class="text-sm" for="workspace-domain-auto-join">
            {autoJoinLabel(domain.claimedDomain)}
          </label>
          <Switch
            id="workspace-domain-auto-join"
            checked={domain.autoJoinEnabled}
            disabled={domain.savingAutoJoin}
            onCheckedChange={domain.setAutoJoin}
          />
        </div>

        {#if domain.autoJoinFailure}
          <p class="text-sm text-destructive">{domain.autoJoinFailure}</p>
        {/if}

        <AlertDialog.Root>
          <AlertDialog.Trigger
            class={buttonVariants({ variant: "outline" })}
            disabled={domain.releasing}
          >
            {#if domain.releasing}
              <LoaderCircle class="mr-2 size-4 animate-spin" />
            {/if}
            {RELEASE_DOMAIN_LABEL}
          </AlertDialog.Trigger>
          <AlertDialog.Content>
            <AlertDialog.Header>
              <AlertDialog.Title>{releaseConfirmTitle(domain.claimedDomain)}</AlertDialog.Title>
              <AlertDialog.Description>
                {releaseConfirmBody({
                  domain: domain.claimedDomain,
                  workspace: domain.workspaceName,
                })}
              </AlertDialog.Description>
            </AlertDialog.Header>
            <AlertDialog.Footer>
              <AlertDialog.Cancel>{KEEP_DOMAIN_LABEL}</AlertDialog.Cancel>
              <AlertDialog.Action
                class={buttonVariants({ variant: "destructive" })}
                onclick={domain.release}
              >
                {RELEASE_LABEL}
              </AlertDialog.Action>
            </AlertDialog.Footer>
          </AlertDialog.Content>
        </AlertDialog.Root>

        {#if domain.releaseFailure}
          <p class="text-sm text-destructive">{domain.releaseFailure}</p>
        {/if}
      </div>
    {/if}
  </section>
{/if}
