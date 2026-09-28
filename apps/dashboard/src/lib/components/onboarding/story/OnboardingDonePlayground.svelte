<script lang="ts">
  import type { FlowWorld } from "$lib/story/fakeBackend";
  import CircleCheck from "@lucide/svelte/icons/circle-check";
  import { Array } from "effect";
  import LogoOnly from "$lib/components/LogoOnly.svelte";
  import SlackImportHomeCard from "$lib/components/slackImport/home/SlackImportHomeCard.svelte";
  import { useSlackImportHome } from "$lib/components/slackImport/home/slackImportHome.svelte";

  interface Props {
    world: FlowWorld;
  }

  const { world }: Props = $props();

  const home = useSlackImportHome();

  const circles = $derived(Math.max(world.slack.circles.length - 1, 0));
  const invited = $derived(
    (world.slack.fields?.invitedCount ?? 0) + world.onboarding.invitedEmails.length,
  );
  const tools = $derived(
    Array.filter(world.onboarding.connections, (connection) => connection.status === "ACTIVE")
      .length + world.onboarding.integrations.length,
  );
  const lines = $derived([
    `Workspace ${world.onboarding.org?.name ?? "Acme"} is ready`, // i18n-ignore: storybook playground
    circles > 0 ? `${circles} circles came over from Slack` : "No Slack circles this time", // i18n-ignore: storybook playground
    invited > 0 ? `${invited} people invited` : "Nobody invited yet", // i18n-ignore: storybook playground
    tools > 0 ? `${tools} tools connected` : "No tools connected yet", // i18n-ignore: storybook playground
    world.onboarding.modelProviders.length > 0
      ? "Agents are connected"
      : "Agents can be connected later", // i18n-ignore: storybook playground
  ]);
</script>

<div class="flex min-h-full w-full flex-col px-4 py-6 sm:py-12">
  <div class="mx-auto flex w-full max-w-md flex-col gap-8">
    <LogoOnly class="mx-auto h-5 w-auto" aria-hidden="true" />

    <div class="flex flex-col gap-2">
      <!-- i18n-ignore: storybook playground -->
      <h1 class="text-2xl font-semibold tracking-[-0.02em]">You're in</h1>
      <!-- i18n-ignore: storybook playground -->
      <p class="text-sm text-muted-foreground">
        This is where onboarding hands over to Home. The Slack history keeps importing in the
        background.
      </p>
    </div>

    <ul class="flex flex-col gap-2 rounded-xl border border-border/70 px-4 py-3 text-[13px]">
      {#each lines as line (line)}
        <li class="flex items-center gap-2">
          <CircleCheck class="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          {line}
        </li>
      {/each}
    </ul>

    <SlackImportHomeCard {home} standalone />
  </div>
</div>
