<script lang="ts">
  import type { DiscordWizardStep } from "$lib/components/chatImport/discord/types";
  import type { FlowWorld } from "$lib/story/fakeBackend";
  import { onMount, untrack } from "svelte";
  import { on } from "svelte/events";
  import DiscordWizard from "$lib/components/chatImport/discord/wizard/DiscordWizard.svelte";
  import {
    DISCORD_CONSENT_HASH,
    DISCORD_FAKE_HANDOFF,
  } from "$lib/story/fakeBackend/discordHandlers";
  import DiscordConsentPlayground from "./DiscordConsentPlayground.svelte";

  interface Props {
    world: FlowWorld;
    initialStep?: DiscordWizardStep;
  }

  const { world, initialStep }: Props = $props();

  let requested = $state<string | null>(untrack(() => initialStep ?? null));
  let handoff = $state<string | null>(null);
  let failureParam = $state<string | null>(null);
  let consentOpen = $state(false);
  let epoch = $state(0);

  const remount = () => {
    consentOpen = false;
    epoch += 1;
  };

  const authorize = (administrator: boolean) => {
    handoff = administrator ? DISCORD_FAKE_HANDOFF : null;
    failureParam = administrator ? null : "missing_permissions";
    remount();
  };

  const cancel = () => {
    handoff = null;
    failureParam = "denied";
    remount();
  };

  const clearParams = () => {
    handoff = null;
    failureParam = null;
  };

  onMount(() =>
    on(window, "hashchange", () => {
      if (location.hash !== DISCORD_CONSENT_HASH) return;

      location.hash = "";
      consentOpen = true;
    }),
  );
</script>

{#key epoch}
  <DiscordWizard
    enabled
    {requested}
    {failureParam}
    {handoff}
    returnTo="/onboarding/discord"
    onStep={(step) => (requested = step)}
    onClearParams={clearParams}
  />
{/key}

{#if consentOpen}
  <DiscordConsentPlayground
    serverName={world.slack.seed.teamName}
    serverIconUrl={world.slack.seed.iconUrl}
    onAuthorize={authorize}
    onCancel={cancel}
  />
{/if}
