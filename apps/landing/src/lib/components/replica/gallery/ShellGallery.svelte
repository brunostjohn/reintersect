<script module lang="ts">
  import { PEOPLE } from "$lib/story/fixtures";

  const PANE_PEOPLE = [PEOPLE.maya, PEOPLE.leo, PEOPLE.sam];

  const COMPACT_STATE_IDS: readonly string[] = [
    "hero-chat",
    "hero-board",
    "knows-hint",
    "waiting-why",
    "waiting-catch-up",
    "decision-nudge",
    "remembers",
  ];
</script>

<script lang="ts">
  import type { ShellState } from "./shellStates";
  import ChatView from "$lib/components/replica/chat/ChatView.svelte";
  import ConversationsPage from "$lib/components/replica/conversations/ConversationsPage.svelte";
  import ConversationPane from "$lib/components/replica/pane/ConversationPane.svelte";
  import ReplicaRoot from "$lib/components/replica/ReplicaRoot.svelte";
  import AppShell from "$lib/components/replica/shell/AppShell.svelte";
  import { SHELL_STATES } from "./shellStates";

  const compactStates = SHELL_STATES.filter((state) => COMPACT_STATE_IDS.includes(state.id));
</script>

{#snippet canvas(state: ShellState, compact: boolean)}
  {#snippet boardView()}
    {#if state.board}
      <ConversationsPage
        cards={state.board}
        {compact}
        viewer={state.shell.viewer}
        scroll={state.boardScroll}
      />
    {/if}
  {/snippet}

  {#snippet paneView()}
    {#if state.pane}
      <ConversationPane display={state.pane} people={PANE_PEOPLE} {compact} />
    {/if}
  {/snippet}

  <ReplicaRoot {compact}>
    <AppShell
      shell={state.shell}
      {compact}
      board={state.board ? boardView : undefined}
      pane={state.pane ? paneView : undefined}
    >
      <ChatView {...state.chat} {compact} />
    </AppShell>
  </ReplicaRoot>
{/snippet}

<section class="shell-gallery" data-gallery="shell">
  <h2 class="shell-gallery-heading">Shell, chat and board at 1280 by 820</h2>

  {#each SHELL_STATES as state (state.id)}
    <figure class="shell-gallery-item" id="shell-{state.id}">
      <figcaption>{state.label}</figcaption>
      <div class="shell-gallery-desktop">{@render canvas(state, false)}</div>
    </figure>
  {/each}

  <h2 class="shell-gallery-heading">Compact at 390 wide</h2>

  <div class="shell-gallery-compact-row">
    {#each compactStates as state (state.id)}
      <figure class="shell-gallery-item" id="shell-compact-{state.id}">
        <figcaption>{state.label}</figcaption>
        <div class="shell-gallery-phone">{@render canvas(state, true)}</div>
      </figure>
    {/each}
  </div>
</section>

<style>
  .shell-gallery {
    display: flex;
    flex-direction: column;
    gap: 40px;
    padding: 40px 24px 80px;
  }

  .shell-gallery-heading {
    color: #fafafa;
    font-size: 20px;
    font-weight: 600;
  }

  .shell-gallery-item {
    display: flex;
    flex-direction: column;
    gap: 12px;
    margin: 0;
  }

  .shell-gallery-item figcaption {
    color: #a1a1aa;
    font-size: 14px;
  }

  .shell-gallery-desktop {
    max-width: 100%;
    overflow-x: auto;
  }

  .shell-gallery-desktop > :global(*) {
    width: max-content;
    border: 1px solid #303036;
    border-radius: 12px;
    overflow: hidden;
  }

  .shell-gallery-compact-row {
    display: flex;
    flex-wrap: wrap;
    gap: 32px;
  }

  .shell-gallery-phone {
    display: flex;
    width: 390px;
    height: 780px;
    overflow: auto;
    border: 1px solid #303036;
    border-radius: 24px;
  }

  .shell-gallery-phone > :global(*) {
    flex: 1;
    min-height: 100%;
  }
</style>
