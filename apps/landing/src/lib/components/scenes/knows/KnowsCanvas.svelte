<script module lang="ts">
  import type { ComposerDisplay } from "$lib/components/replica/types";
  import { composerPlaceholder } from "$lib/components/replica/base/chrome";
  import { circleById, SHEET } from "$lib/story/fixtures";
  import { productHistory } from "./chat";

  const HISTORY = productHistory("discussing");

  const DATA_COMPOSER: ComposerDisplay = {
    placeholder: composerPlaceholder(circleById("data").name),
    text: "",
    sendPress: 0,
  };

  const [STEPS_SHEET = ""] = SHEET.sheets;
</script>

<script lang="ts">
  import type { ShellDisplay } from "$lib/components/replica/types";
  import type { KnowsState } from "./types";
  import ChatView from "$lib/components/replica/chat/ChatView.svelte";
  import SheetDialog from "$lib/components/replica/files/SheetDialog.svelte";
  import ReplicaRoot from "$lib/components/replica/ReplicaRoot.svelte";
  import AppShell from "$lib/components/replica/shell/AppShell.svelte";
  import { PRODUCT_COMPOSER } from "$lib/components/scenes/decision/product-chat";
  import { dataHistory } from "$lib/story/data-history";
  import { questionEntry } from "./chat";

  interface Props {
    state: KnowsState;
    compact: boolean;
    elapsedMs: number;
  }

  const { state, compact, elapsedMs }: Props = $props();

  const shell = $derived<ShellDisplay>({ circle: state.circle, lens: "chat", lensProgress: 1 });
  const productEntries = $derived([
    ...(compact ? HISTORY.recent : HISTORY.full),
    questionEntry({
      phase: "discussing",
      progress: state.question,
      tag: state.tag,
      hint: state.hint,
      hintHighlight: state.hintFlash,
      reaction: state.reaction,
    }),
  ]);
  const dataEntries = $derived.by(() => {
    const history = dataHistory(state.flash);

    return compact ? history.recent : history.full;
  });
  const layerClass = $derived(
    compact ? "flex min-w-0 flex-col" : "absolute inset-0 flex min-h-0 flex-col",
  );
  const gridArea = $derived(compact ? "1 / 1" : undefined);
</script>

{#snippet sheetOverlay()}
  <SheetDialog
    sheet={SHEET}
    progress={state.sheet}
    activeSheet={STEPS_SHEET}
    {compact}
    scrollX={state.scrollX}
  />
{/snippet}

<ReplicaRoot {compact}>
  <AppShell {shell} {compact} overlay={state.sheet > 0 ? sheetOverlay : undefined}>
    <div class={compact ? "grid flex-1 grid-cols-[minmax(0,1fr)]" : "relative min-h-0 flex-1"}>
      <div
        class={layerClass}
        style:grid-area={gridArea}
        style:opacity={1 - state.data}
        style:visibility={state.data < 1 ? undefined : "hidden"}
        data-knows-layer="product"
      >
        <ChatView entries={productEntries} composer={PRODUCT_COMPOSER} {compact} {elapsedMs} />
      </div>

      <div
        class={layerClass}
        style:grid-area={gridArea}
        style:opacity={state.data}
        style:visibility={state.data > 0 ? undefined : "hidden"}
        data-knows-layer="data"
      >
        <ChatView entries={dataEntries} composer={DATA_COMPOSER} {compact} {elapsedMs} />
      </div>
    </div>
  </AppShell>
</ReplicaRoot>
