<script lang="ts">
  import type { ChatImportProvider } from "$lib/components/chatImport/types";
  import { m } from "@reintersect/copy/messages";
  import { Option } from "effect";
  import { resolve } from "$app/paths";
  import { useChatImport } from "$lib/components/chatImport/useChatImport.svelte";
  import OnboardingShell from "$lib/components/onboarding/OnboardingShell.svelte";
  import StepActions from "$lib/components/onboarding/StepActions.svelte";
  import { IMPORT_WIZARD_PATHS } from "$lib/components/onboarding/steps";
  import { useOnboardingFlow } from "$lib/components/onboarding/useOnboardingFlow.svelte";
  import SourcePicker from "./SourcePicker.svelte";
  import { sourcePickerView } from "./sourcePickerView";

  interface Props {
    providers: readonly ChatImportProvider[];
  }

  const { providers }: Props = $props();

  const flow = useOnboardingFlow();
  const importState = useChatImport(() => providers.length > 0);

  const view = $derived(
    sourcePickerView({
      providers,
      current: importState.current,
      redirecting: Option.isSome(flow.redirectTarget),
    }),
  );
  const search = $derived(flow.fromSettings ? "?from=settings" : "");
  const hrefs = $derived({
    slack: `${resolve(IMPORT_WIZARD_PATHS.slack)}${search}`,
    discord: `${resolve(IMPORT_WIZARD_PATHS.discord)}${search}`,
  });
</script>

<OnboardingShell
  showProgress={!flow.fromSettings}
  back={{
    available: flow.fromSettings || flow.canGoBack,
    go: () => (flow.fromSettings ? flow.finishLater() : flow.back()),
  }}
  title={m.chat_import_picker_title()}
  description={m.chat_import_picker_description()}
>
  <SourcePicker {view} {hrefs} />

  {#if !flow.fromSettings}
    <StepActions showPrimary={false} skippable onSkip={() => void flow.skip()} />
  {/if}
</OnboardingShell>
