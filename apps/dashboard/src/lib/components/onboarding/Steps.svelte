<script lang="ts">
  import { auth } from "$lib/authClient";
  import Step1 from "./Step1.svelte";
  import Step2 from "./Step2.svelte";
  import Step3 from "./Step3.svelte";
  import StepContainer from "./StepContainer.svelte";

  let stepCurrent = $state(1);

  const stepText = [
    { title: "Welcome to Reintersect", description: "Let's create your account" },
    { title: "It's good to meet you", description: "Let's create your workspace" },
    { title: "It's good to meet you", description: "Let's get started" },
  ];

  const sessionStore = auth.useSession();
  const { data: session } = $derived($sessionStore);
  const orgStore = auth.useActiveOrganization();
  const { data: org } = $derived($orgStore);
</script>

<StepContainer
  onContinue={() => (stepCurrent += 1)}
  onBack={() => (stepCurrent -= 1)}
  showBack={stepCurrent > 1}
  progress={(stepCurrent / 3) * 100}
  showContinue={stepCurrent !== 1 && stepCurrent !== 2}
>
  {#snippet topText()}
    {#if stepCurrent === 2}
      It's good to meet you, {session?.user?.firstName}
    {:else if stepCurrent === 3}
      We're ready for you, {org?.name}
    {:else}
      {stepText[stepCurrent - 1]!.title}
    {/if}
  {/snippet}

  {#snippet description()}
    {stepText[stepCurrent - 1]!.description}
  {/snippet}

  {#snippet step({ continueFn })}
    {#if stepCurrent === 1}
      <Step1 {continueFn} />
    {:else if stepCurrent === 2}
      <Step2 {continueFn} />
    {:else if stepCurrent === 3}
      <Step3 />
    {/if}
  {/snippet}
</StepContainer>
