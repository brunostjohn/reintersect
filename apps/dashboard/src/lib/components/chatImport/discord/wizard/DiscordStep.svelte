<script lang="ts">
  import type {
    DiscordStepNavigation,
    DiscordWizardStep,
  } from "$lib/components/chatImport/discord/types";
  import { Array } from "effect";
  import { goto } from "$app/navigation";
  import { page } from "$app/state";
  import { useDiscordImportFlag } from "$lib/components/chatImport/useDiscordImportFlag.svelte";
  import DiscordWizard from "./DiscordWizard.svelte";

  const TRANSIENT_PARAMS = ["discordHandoff", "chatImport", "step"];

  const flag = useDiscordImportFlag();

  const keptParams = $derived(
    Array.filter([...page.url.searchParams], ([name]) => !Array.contains(TRANSIENT_PARAMS, name)),
  );
  const requested = $derived(page.url.searchParams.get("step"));

  const hrefWith = (step: string | null) => {
    const search = new URLSearchParams(
      step === null ? keptParams : Array.append(keptParams, ["step", step]),
    ).toString();

    return search.length > 0 ? `${page.url.pathname}?${search}` : page.url.pathname;
  };

  const returnTo = $derived(hrefWith(null));

  const onStep = (step: DiscordWizardStep, navigation: DiscordStepNavigation) =>
    void goto(hrefWith(step), {
      replaceState: navigation === "replace",
      keepFocus: true,
      noScroll: true,
    });

  const onClearParams = () =>
    void goto(hrefWith(requested), { replaceState: true, keepFocus: true, noScroll: true });
</script>

<DiscordWizard
  enabled={flag.flagValue === true}
  {requested}
  failureParam={page.url.searchParams.get("chatImport")}
  handoff={page.url.searchParams.get("discordHandoff")}
  {returnTo}
  {onStep}
  {onClearParams}
/>
