<script lang="ts">
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import LoaderCircle from "@lucide/svelte/icons/loader-circle";
  import { m } from "@reintersect/copy/messages";
  import { Button } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { useSetupSkip } from "$lib/components/setup";
  import { useZeroQuery } from "$lib/components/zero";
  import {
    CLAIM_DOMAIN_LABEL,
    DOMAIN_PREVIEW_FAILED_LINE,
    DOMAIN_STEP_CONTINUE_LABEL,
    DOMAIN_STEP_TITLE,
    domainReasonLine,
    domainStepAlreadyClaimedLine,
    domainStepDescription,
    TRY_AGAIN_LABEL,
  } from "./domainStepCopy";
  import OnboardingShell from "./OnboardingShell.svelte";
  import StepActions from "./StepActions.svelte";
  import { useDomainStep } from "./useDomainStep.svelte";
  import { useOnboardingFlow } from "./useOnboardingFlow.svelte";

  const flow = useOnboardingFlow();
  const step = useDomainStep();
  const setupSkip = useSetupSkip();
  const slackImport = useZeroQuery(() =>
    flow.includeSlack ? queries.slackImports.current({}) : undefined,
  );

  const slackUsesDomain = $derived(
    step.domain.length > 0 &&
      slackImport.current?.slackEmailDomain?.toLowerCase() === step.domain.toLowerCase(),
  );

  const description = $derived(
    domainStepDescription({ domain: step.domain, workspace: step.workspace }),
  );
  const stateLine = $derived.by(() => {
    const { domain } = step;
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

    step.claim(() => void flow.continue());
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
      {:else if step.claimed || step.claimable}
        <CircleCheck
          class="size-4 shrink-0 text-green-600 dark:text-green-400"
          aria-hidden="true"
        />
        <span class="sr-only">{m.onboarding_domain_available()}</span>
      {/if}
    </div>
  </div>

  {#if slackUsesDomain}
    <p class="mt-3 text-[13px] text-muted-foreground">
      {m.onboarding_domain_slack_uses_domain({ domain: step.domain })}
    </p>
  {/if}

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
