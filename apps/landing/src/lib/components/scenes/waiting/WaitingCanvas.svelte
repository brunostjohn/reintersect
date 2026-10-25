<script module lang="ts">
  import type { ChatEntry, ShellDisplay } from "$lib/components/replica/types";
  import type { ChecklistStatus } from "./types";
  import { productHistory, questionEntry } from "$lib/components/scenes/knows/chat";
  import { CATCH_UP, PRODUCT_MESSAGES } from "$lib/story/fixtures";

  const CHECKLIST = PRODUCT_MESSAGES.whichSteps.conversation;

  const askedHistory = () => {
    const history = productHistory("discussing");
    const asked = questionEntry({ phase: "discussing", progress: 1, tag: 1, hint: 1, reaction: 1 });

    return { full: [...history.full, asked], recent: [...history.recent, asked] };
  };

  const HISTORY = askedHistory();

  const withStatus = (entries: readonly ChatEntry[], status: ChecklistStatus) =>
    entries.map((entry): ChatEntry => {
      if (entry.kind !== "message" || entry.message.conversation !== CHECKLIST) return entry;
      if (!entry.display.tag) return entry;

      const tag = {
        ...entry.display.tag,
        from: status.from,
        phase: status.to,
        phaseProgress: status.progress,
      };

      return { ...entry, display: { ...entry.display, tag } };
    });

  const MAYA_SHELL: ShellDisplay = { circle: "product", lens: "chat", lensProgress: 1 };

  const SAM_SHELL: ShellDisplay = {
    ...MAYA_SHELL,
    viewer: "sam",
    waitingOnYou: CATCH_UP.waitingOnYou,
  };

  const LIT_IDS: readonly string[] = [
    PRODUCT_MESSAGES.whichSteps.id,
    PRODUCT_MESSAGES.stillCurrent.id,
    PRODUCT_MESSAGES.pulledTuesday.id,
  ];
</script>

<script lang="ts">
  import type {
    CatchUpDisplay,
    FocusDisplay,
    ViewerHandoff,
    WhyDisplay,
  } from "$lib/components/replica/types";
  import type { WaitingState } from "./types";
  import ChatView from "$lib/components/replica/chat/ChatView.svelte";
  import { dayEntry, messageEntry } from "$lib/components/replica/chat/entries";
  import ReplicaRoot from "$lib/components/replica/ReplicaRoot.svelte";
  import AppShell from "$lib/components/replica/shell/AppShell.svelte";
  import { PRODUCT_COMPOSER } from "$lib/components/scenes/decision/product-chat";
  import { DAY_LABELS, WHY_WAITING_ON_SAM } from "$lib/story/fixtures";

  interface Props {
    state: WaitingState;
    compact: boolean;
    elapsedMs: number;
  }

  const { state, compact, elapsedMs }: Props = $props();

  const sam = $derived(state.viewer === "sam");
  const history = $derived(compact ? HISTORY.recent : HISTORY.full);
  const entries = $derived(
    withStatus(
      [
        ...history,
        messageEntry({
          message: PRODUCT_MESSAGES.stillCurrent,
          display: {
            grouped: true,
            progress: state.mention,
            tag: { progress: state.mentionTag, phase: state.status.to },
            flash: state.flash,
          },
        }),
        dayEntry({ id: "day-today", label: DAY_LABELS.today, progress: state.reply }),
        messageEntry({
          message: PRODUCT_MESSAGES.pulledTuesday,
          display: {
            progress: state.reply,
            tag: { progress: state.replyTag, phase: state.status.to },
          },
        }),
      ],
      state.status,
    ),
  );
  const why = $derived<WhyDisplay | null>(
    state.why > 0 ? { why: WHY_WAITING_ON_SAM, progress: state.why } : null,
  );
  const pressed = $derived<CatchUpDisplay["pressed"]>(state.pressed ? "waitingOnYou" : null);
  const catchUp = $derived<CatchUpDisplay | null>(
    sam ? { progress: state.catchUp, pressed } : null,
  );
  const handoff = $derived<ViewerHandoff | null>(
    sam && state.handoff < 1 ? { from: "maya", progress: state.handoff } : null,
  );
  const focus = $derived<FocusDisplay | null>(
    state.focus > 0 ? { mode: "focus", messageIds: LIT_IDS, progress: state.focus } : null,
  );
</script>

<ReplicaRoot {compact}>
  <AppShell shell={sam ? SAM_SHELL : MAYA_SHELL} {compact}>
    <ChatView
      {entries}
      {focus}
      {catchUp}
      {why}
      composer={PRODUCT_COMPOSER}
      {compact}
      {elapsedMs}
      viewer={state.viewer}
      {handoff}
    />
  </AppShell>
</ReplicaRoot>
