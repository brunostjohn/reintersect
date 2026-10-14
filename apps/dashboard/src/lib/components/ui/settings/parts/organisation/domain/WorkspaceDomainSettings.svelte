<script lang="ts">
  import Link2Off from "@lucide/svelte/icons/link-2-off";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import {
    AlertDialog,
    Button,
    buttonVariants,
    cn,
    Input,
    Skeleton,
    Switch,
  } from "@reintersect/ui";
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

  const ROW_CLASS = "flex items-center gap-4 px-4 py-4 @sm:px-5";
  const CARD_CLASS = "@container overflow-hidden rounded-xl border border-muted-foreground/20";
</script>

{#snippet heading(description?: string)}
  <h2 id="workspace-domain-heading" class="text-[15px] font-medium">{DOMAIN_HEADING}</h2>
  {#if description}
    <p class="mt-px text-pretty text-[13px] text-muted-foreground">{description}</p>
  {/if}
{/snippet}

{#snippet autoJoinRow(domainName: string, checked: boolean, onchange: (next: boolean) => void)}
  <div class={cn(ROW_CLASS, "border-t border-border/70")}>
    <label for="workspace-domain-auto-join" class="min-w-0 flex-1 text-sm font-medium select-none">
      {autoJoinLabel(domainName)}
      {#if domain.autoJoinFailure}
        <span role="alert" class="mt-px block text-[13px] font-normal text-destructive">
          {domain.autoJoinFailure}
        </span>
      {/if}
    </label>
    <Switch
      id="workspace-domain-auto-join"
      class="shrink-0"
      {checked}
      disabled={domain.savingAutoJoin}
      onCheckedChange={onchange}
    />
  </div>
{/snippet}

{#if !domain.ready}
  <section aria-label={DOMAIN_HEADING} aria-busy="true">
    <Skeleton class="h-4 w-28" />
    <Skeleton class="mt-1.5 mb-3 h-3 w-72 max-w-full" />
    <div class={CARD_CLASS}>
      <div class={ROW_CLASS}>
        <div class="min-w-0 flex-1 space-y-2">
          <Skeleton class="h-3.5 w-24" />
          <Skeleton class="h-9 w-full rounded-md" />
        </div>
      </div>
      <div class={cn(ROW_CLASS, "border-t border-border/70")}>
        <Skeleton class="h-3.5 w-48 flex-1" />
        <Skeleton class="h-6 w-11 shrink-0 rounded-full" />
      </div>
    </div>
  </section>
{:else if domain.isAdmin}
  <section aria-labelledby="workspace-domain-heading">
    <div class="mb-3">{@render heading()}</div>
    <div class={CARD_CLASS}>
      <div class={ROW_CLASS}>
        <p class="min-w-0 flex-1 text-pretty text-[13px] text-muted-foreground">
          {domain.claimedDomain === null
            ? ADMIN_NO_DOMAIN_LINE
            : adminDomainLine({ domain: domain.claimedDomain, autoJoin: domain.autoJoinEnabled })}
        </p>
      </div>
    </div>
  </section>
{:else if domain.isOwner}
  <section aria-labelledby="workspace-domain-heading">
    <div class="mb-3">{@render heading(domainDescription(domain.workspaceName))}</div>
    <div class={CARD_CLASS}>
      {#if domain.claimedDomain === null}
        <div class="@container/domain-row px-4 pt-4 pb-3 @sm:px-5">
          <label class="block text-sm font-medium" for="workspace-email-domain">
            {m.settings_workspace_domain_field_label()}
          </label>
          <div
            class="mt-1.5 flex flex-col gap-2 @[28rem]/domain-row:flex-row @[28rem]/domain-row:items-center"
          >
            <!-- i18n-ignore: example domain -->
            <Input
              id="workspace-email-domain"
              autocomplete="off"
              spellcheck={false}
              placeholder="acme.com"
              disabled={domain.claiming}
              value={domain.input}
              aria-describedby="workspace-email-domain-line"
              class="h-9 min-w-0 flex-1 rounded-md bg-transparent px-3 text-base md:text-[13px]"
              oninput={(event) => domain.handleInput(event.currentTarget.value)}
            />
            <Button
              variant="secondary"
              size="sm"
              class="h-8 shrink-0 self-start text-[13px] @[28rem]/domain-row:self-auto"
              disabled={!domain.canClaim}
              onclick={domain.claim}
            >
              {#if domain.claiming || domain.previewing}
                <LoaderCircle class="size-3.5 animate-spin" />
              {/if}
              {CLAIM_DOMAIN_LABEL}
            </Button>
          </div>
          <div id="workspace-email-domain-line" class="min-h-6 pt-1 text-[13px] leading-5">
            {#if domain.claimFailure}
              <p role="alert" class="text-destructive">{domain.claimFailure}</p>
            {:else if domain.previewFailed}
              <p class="text-muted-foreground">
                {DOMAIN_PREVIEW_FAILED_LINE}
                <button
                  type="button"
                  class="ml-1 font-medium text-foreground underline-offset-2 hover:underline"
                  onclick={() => domain.retryPreview()}
                >
                  {TRY_AGAIN_LABEL}
                </button>
              </p>
            {:else if domain.reasonLine}
              <p class="text-muted-foreground">{domain.reasonLine}</p>
            {/if}
          </div>
        </div>
        {@render autoJoinRow(domain.typedDomain, domain.autoJoin, (next) => {
          domain.autoJoin = next;
        })}
      {:else}
        <div class={ROW_CLASS}>
          <div class="min-w-0 flex-1">
            <p class="truncate text-sm font-medium">{domain.claimedDomain}</p>
            <p class="mt-px text-pretty text-[13px] text-muted-foreground">
              {claimedDomainLine({
                domain: domain.claimedDomain,
                autoJoin: domain.autoJoinEnabled,
              })}
            </p>
            {#if domain.releaseFailure}
              <p role="alert" class="mt-px text-[13px] text-destructive">
                {domain.releaseFailure}
              </p>
            {/if}
          </div>
          <AlertDialog.Root>
            <AlertDialog.Trigger
              class={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-8 shrink-0 gap-1.5 text-[13px] text-destructive hover:text-destructive",
              )}
              aria-label={RELEASE_DOMAIN_LABEL}
              disabled={domain.releasing}
            >
              {#if domain.releasing}
                <LoaderCircle class="size-3.5 animate-spin" />
              {:else}
                <Link2Off class="size-3.5" />
              {/if}
              {RELEASE_LABEL}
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
        </div>
        {@render autoJoinRow(domain.claimedDomain, domain.autoJoinEnabled, domain.setAutoJoin)}
      {/if}
    </div>
  </section>
{/if}
