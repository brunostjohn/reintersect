<script lang="ts">
  import type { SearchResult } from "$lib/search/types";
  import type { SearchAnswerStore } from "./answer";
  import { m } from "@reintersect/copy/messages";
  import { Dialog, Drawer, IsPhone } from "@reintersect/ui";
  import { queries } from "@reintersect/zero";
  import { untrack } from "svelte";
  import { useAuthContext } from "$lib/components/authGuard/context";
  import { useCallsFlag } from "$lib/components/calls/useCallsFlag.svelte";
  import { useIntegrationInstalledApps } from "$lib/components/editor/adapters/integrationApps.svelte";
  import { useZeroQuery } from "$lib/components/zero";
  import { useMemoryExtrasFeature } from "$lib/hooks";
  import { useCircleChatFlag } from "$lib/hooks/useCircleChatFlag.svelte";
  import { visibleCategories } from "$lib/search/categories";
  import { createFrecencyAdapter, FRECENCY_RECENT_LIMIT } from "$lib/search/frecency.svelte";
  import { createMeiliSearchRunner } from "$lib/search/meiliSearch.svelte";
  import { createPaletteEngine } from "$lib/search/state.svelte";
  import { createZeroInstantSource } from "$lib/search/zeroInstant.svelte";
  import { useSearchAnswer } from "./answer";
  import PalettePanel from "./PalettePanel.svelte";
  import { usePaletteActions } from "./paletteActions.svelte";
  import { useSelectResult } from "./paletteSelection.svelte";
  import { paletteState } from "./paletteState.svelte";

  interface Props {
    answer?: Pick<SearchAnswerStore, "answer" | "state" | "retry">;
  }

  const { answer: answerOverride }: Props = $props();

  const auth = useAuthContext();
  const isPhone = new IsPhone();
  const actions = usePaletteActions();
  const selection = useSelectResult();
  const memoryExtras = useMemoryExtrasFeature();
  const callsFlag = useCallsFlag();
  const circleChatFlag = useCircleChatFlag();
  const searchesQuery = useZeroQuery(() =>
    paletteState.everOpened
      ? queries.searches({ limit: FRECENCY_RECENT_LIMIT, surface: "palette" })
      : undefined,
  );
  const peopleQuery = useZeroQuery(() => queries.people.myPeople());
  const circlesQuery = useZeroQuery(() => queries.circles.myCircles());
  const installedApps = useIntegrationInstalledApps();

  const agentsEnabled = $derived(selection.agent.enabled === true);
  const callsEnabled = $derived(callsFlag.flagValue === true);
  const directMessagesEnabled = $derived(circleChatFlag.flagValue === true);
  const askDisabled = $derived(selection.agent.ready && !selection.agent.hasModel);
  const categories = $derived(visibleCategories({ agentsEnabled, callsEnabled }));
  const category = $derived(
    categories.some(({ id }) => id === paletteState.category)
      ? paletteState.category
      : "everything",
  );

  const frecency = createFrecencyAdapter(() => searchesQuery.current ?? []);
  const zero = createZeroInstantSource({
    query: () => paletteState.query,
    category: () => category,
    agentsEnabled: () => agentsEnabled,
    people: () => peopleQuery.current ?? [],
    circles: () => circlesQuery.current ?? [],
  });
  const meili = createMeiliSearchRunner({
    auth: () => auth,
    query: () => paletteState.query,
    category: () => category,
    memoryExtras: () => memoryExtras.current && agentsEnabled,
    callsEnabled: () => callsEnabled,
    directMessagesEnabled: () => directMessagesEnabled,
    enabled: () => paletteState.open,
    circles: () => (circlesQuery.current ?? []).flatMap(({ team }) => (team ? [team] : [])),
    apps: () => installedApps?.apps ?? [],
  });
  const engine = createPaletteEngine({
    auth: () => auth,
    query: () => paletteState.query,
    category: () => category,
    agentsEnabled: () => agentsEnabled,
    actions: () => actions.current,
    frecency,
    zero,
    meili,
  });
  const answer =
    untrack(() => answerOverride) ??
    useSearchAnswer({
      enabled: () => memoryExtras.current && category === "everything",
      query: () => paletteState.query,
    });

  const handleSelect = (result: SearchResult) => {
    void selection.select(result, { query: paletteState.query, phase: engine.phase });
  };

  const handleOpenChange = (open: boolean) => {
    if (!open) paletteState.close();
  };
</script>

{#snippet panel(phone: boolean)}
  <PalettePanel
    {engine}
    {categories}
    {category}
    {agentsEnabled}
    {askDisabled}
    {answer}
    {phone}
    onSelect={handleSelect}
  />
{/snippet}

{#if isPhone.current}
  <Drawer.Root
    bind:open={() => paletteState.open, handleOpenChange}
    handleOnly
    noBodyStyles
    repositionInputs={false}
    shouldScaleBackground={false}
  >
    <Drawer.Content
      hideHandle
      class="left-0 top-0 mt-0 h-full max-h-full w-screen overflow-hidden rounded-none border-0 bg-primary-foreground p-0 pt-[env(safe-area-inset-top)] text-primary"
    >
      <Drawer.Title class="sr-only">{m.palette_title()}</Drawer.Title>
      <Drawer.Description class="sr-only">
        {m.palette_description_mobile()}
      </Drawer.Description>
      {@render panel(true)}
    </Drawer.Content>
  </Drawer.Root>
{:else}
  <Dialog.Root bind:open={() => paletteState.open, handleOpenChange}>
    <Dialog.Content
      hideClose
      class="top-[12%] w-[min(calc(100vw-2rem),42rem)] max-w-none translate-y-0 gap-0 overflow-hidden rounded-xl border-card-foreground/15 bg-primary-foreground p-0 text-primary shadow-lg sm:rounded-xl data-[state=closed]:![--tw-exit-translate-y:-0.5rem] data-[state=open]:![--tw-enter-translate-y:-0.5rem]"
    >
      <Dialog.Title class="sr-only">{m.palette_title()}</Dialog.Title>
      <Dialog.Description class="sr-only">
        {m.palette_description_desktop()}
      </Dialog.Description>
      {@render panel(false)}
    </Dialog.Content>
  </Dialog.Root>
{/if}
