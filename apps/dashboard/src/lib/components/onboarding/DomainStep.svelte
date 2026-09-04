<script lang="ts">
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { Button, Label, Switch } from "@reintersect/ui";
  import { useSetupSkip } from "$lib/components/setup";
  import {
    autoJoinLabel,
    CLAIM_DOMAIN_LABEL,
    DOMAIN_PREVIEW_FAILED_LINE,
    DOMAIN_STEP_CONTINUE_LABEL,
    DOMAIN_STEP_TITLE,
    domainClaimedLine,
    domainReasonLine,
    domainStepAlreadyClaimedLine,
    domainStepDescription,
    TRY_AGAIN_LABEL,
  } from "./domainStepCopy";
  import OnboardingShell from "./OnboardingShell.svelte";
  import StepActions from "./StepActions.svelte";
  import { useDomainStep } from "./useDomainStep.svelte";
  import { useOnboardingFlow } from "./useOnboardingFlow.svelte";

  const AUTO_JOIN_FIELD_ID = "onboarding-domain-auto-join";

  const flow = useOnboardingFlow();
  const step = useDomainStep();
  const setupSkip = useSetupSkip();

  const description = $derived(
    domainStepDescription({ domain: step.domain, workspace: step.workspace }),
  );
  const stateLine = $derived.by(() => {
    const { domain } = step;
    if (step.justClaimed) return domainClaimedLine({ domain, autoJoin: step.autoJoin });
    if (step.alreadyClaimed) return domainStepAlreadyClaimedLine(domain);

    const { reason } = step;
    if (step.previewing || step.claimable || reason === null) return null;

    return domainReasonLine(reason, domain);
  });
  const notice = $derived(step.failure ?? stateLine);

  const primary = () => {
    if (step.claimed) {
      void flow.continue();
      return;
    }

    step.claim();
  };

  const skip = () => {
    setupSkip.skip(["domain"]);
    void flow.skip();
  };
</script>

<OnboardingShell title={DOMAIN_STEP_TITLE} {description}>
  <div class="overflow-hidden rounded-xl border border-muted-foreground/20">
    <div class="flex items-center gap-3.5 px-4 py-3.5 sm:px-5">
      <span class="min-w-0 flex-1 truncate text-sm font-medium">@{step.domain}</span>
      {#if step.previewing}
        <LoaderCircle
          class="size-4 shrink-0 animate-spin text-muted-foreground"
          aria-hidden="true"
        />
      {/if}
    </div>

    <div class="border-t border-border/70"></div>

    <div class="flex items-center gap-3.5 px-4 py-3.5 sm:px-5">
      <Label for={AUTO_JOIN_FIELD_ID} class="min-w-0 flex-1 text-sm font-normal">
        {autoJoinLabel(step.domain)}
      </Label>
      <Switch
        id={AUTO_JOIN_FIELD_ID}
        bind:checked={step.autoJoin}
        disabled={step.claimed || step.isPending}
      />
    </div>
  </div>

  {#if step.previewFailed}
    <div class="mt-3 flex items-center gap-3">
      <p class="text-[13px] text-muted-foreground">{DOMAIN_PREVIEW_FAILED_LINE}</p>
      <Button
        variant="ghost"
        size="sm"
        class="h-8 px-2 text-[13px]"
        onclick={() => step.retryPreview()}
      >
        {TRY_AGAIN_LABEL}
      </Button>
    </div>
  {:else if notice}
    <p class="mt-3 text-[13px] text-muted-foreground">{notice}</p>
  {/if}

  <StepActions
    primaryLabel={step.claimed ? DOMAIN_STEP_CONTINUE_LABEL : CLAIM_DOMAIN_LABEL}
    onPrimary={primary}
    primaryDisabled={!(step.claimed || step.claimable)}
    primaryLoading={step.isPending}
    skippable
    onSkip={skip}
  />
</OnboardingShell>
