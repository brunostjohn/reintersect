<script lang="ts">
  import type { ChatImportWizardStep, SlackConnectFailure } from "$lib/components/chatImport/types";
  import type { FlowWorld } from "$lib/story/fakeBackend";
  import { onMount, untrack } from "svelte";
  import { on } from "svelte/events";
  import { EXPIRED_HANDOFF, FAKE_HANDOFF, SLACK_CONSENT_HASH } from "$lib/story/fakeBackend";
  import SlackConsentPlayground from "./SlackConsentPlayground.svelte";
  import SlackWizardStepsPlayground from "./SlackWizardStepsPlayground.svelte";

  interface Props {
    world: FlowWorld;
    initialStep?: ChatImportWizardStep;
  }

  const { world, initialStep }: Props = $props();

  const EXPIRY_HINT =
    "This run expires the first sign-in on purpose. Allow shows the expired error, Cancel shows the denied one."; // i18n-ignore: storybook playground

  let requested = $state<ChatImportWizardStep | undefined>(untrack(() => initialStep));
  let handoff = $state<string>();
  let failure = $state<SlackConnectFailure>();
  let consentOpen = $state(false);
  let epoch = $state(0);

  const expiresNext = $derived(
    world.slack.failures.expireFirstHandoff && world.slack.handoffsSeen === 0,
  );

  const remount = () => {
    consentOpen = false;
    epoch += 1;
  };

  const allow = () => {
    handoff = expiresNext ? EXPIRED_HANDOFF : FAKE_HANDOFF;
    failure = undefined;
    world.slack.handoffsSeen += 1;
    remount();
  };

  const cancel = () => {
    handoff = undefined;
    failure = "denied";
    world.slack.handoffsSeen += 1;
    remount();
  };

  onMount(() =>
    on(window, "hashchange", () => {
      if (location.hash !== SLACK_CONSENT_HASH) return;

      location.hash = "";
      consentOpen = true;
    }),
  );
</script>

{#key epoch}
  <SlackWizardStepsPlayground
    bind:requested
    {handoff}
    {failure}
    onClearFailure={() => (failure = undefined)}
  />
{/key}

{#if consentOpen}
  <SlackConsentPlayground
    teamName={world.slack.seed.teamName}
    teamIconUrl={world.slack.seed.iconUrl}
    hint={expiresNext ? EXPIRY_HINT : undefined}
    onAllow={allow}
    onCancel={cancel}
  />
{/if}
