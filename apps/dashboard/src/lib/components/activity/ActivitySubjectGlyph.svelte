<script module lang="ts">
  import type { ActivitySubjectKind } from "@reintersect/effect/schema";
  import Blocks from "@lucide/svelte/icons/blocks";
  import BookOpenText from "@lucide/svelte/icons/book-open-text";
  import Bot from "@lucide/svelte/icons/bot";
  import CalendarClock from "@lucide/svelte/icons/calendar-clock";
  import FolderInput from "@lucide/svelte/icons/folder-input";
  import Gavel from "@lucide/svelte/icons/gavel";
  import KeyRound from "@lucide/svelte/icons/key-round";
  import MessageSquare from "@lucide/svelte/icons/message-square";
  import MessagesSquare from "@lucide/svelte/icons/messages-square";
  import PackageCheck from "@lucide/svelte/icons/package-check";
  import Phone from "@lucide/svelte/icons/phone";
  import Unplug from "@lucide/svelte/icons/unplug";
  import UsersRound from "@lucide/svelte/icons/users-round";

  const SUBJECT_ICONS: Readonly<Record<ActivitySubjectKind, typeof Bot>> = {
    conversation: MessagesSquare,
    chatMessage: MessagesSquare,
    dm: MessageSquare,
    agentChat: Bot,
    call: Phone,
    decision: Gavel,
    promise: CalendarClock,
    integration: Unplug,
    appStream: Blocks,
    moveRequest: FolderInput,
    circle: UsersRound,
    appPublishRequest: PackageCheck,
    modelAccount: KeyRound,
    story: BookOpenText,
  };

  const GLYPH = "size-3.5 shrink-0";

  const QUIET = "text-muted-foreground";
</script>

<script lang="ts">
  import type { ConversationType } from "@reintersect/database/browser";
  import type { ActivityReason } from "@reintersect/effect/schema";
  import type { ActivityEntry } from "./types";
  import { PhaseGlyph } from "@reintersect/ui/phaseGlyph";
  import { cn } from "@reintersect/ui/utils";
  import { reasonTone } from "./activityReasons";
  import { agentGlyph } from "./agentGlyph";

  interface Props {
    entry: Pick<ActivityEntry, "subjectKind" | "phase"> & {
      readonly reason?: ActivityReason;
      readonly agentKind?: ConversationType | null;
    };
    class?: string;
  }

  const { entry, class: className }: Props = $props();

  const Icon = $derived(SUBJECT_ICONS[entry.subjectKind]);
  const AgentIcon = $derived(agentGlyph(entry.agentKind));
  const tone = $derived(reasonTone(entry.reason));
</script>

{#if (entry.subjectKind === "conversation" || entry.subjectKind === "chatMessage") && entry.phase !== null}
  <PhaseGlyph phase={entry.phase} class={cn(tone, className)} />
{:else if entry.subjectKind === "agentChat"}
  <AgentIcon
    class={cn(GLYPH, tone ?? "text-foreground/80", className)}
    aria-hidden="true"
    data-agent-glyph={entry.agentKind ?? "reintersect"}
  />
{:else}
  <Icon class={cn(GLYPH, tone ?? QUIET, className)} aria-hidden="true" />
{/if}
