import type { LucideIcon } from "lucide-react-native";
import type { PromiseMachineChange } from "@/components/chat/model/promises";
import type { ContextPromise } from "./types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { CalendarClock } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { PROMISE_GLYPHS } from "@/components/chat/extras/promiseChipParts";
import {
  isPromisePastDue,
  promiseDueLabel,
  promiseMachineLabel,
} from "@/components/chat/extras/promiseLabels";
import { ChatActorAvatar } from "@/components/chat/rows/ChatActorAvatar";
import { phaseToneColor } from "@/components/chat/rows/statusVisuals";
import { MachineText } from "@/components/circleChat/machine/MachineText";
import { Icon } from "@/components/native/Icon";
import { MACHINE_TITLE_TONE } from "@/components/posts/conversationText";
import { useResolvedScheme, useTheme } from "@/hooks/useTheme";

const OWNER_SIZE = 16;
const LINE_GLYPH_SIZE = 12;
const TEXT_LINES = 3;
const LINE_HIT_SLOP = { top: 6, bottom: 6 } as const;

export const promiseOwnerLabel = ({ mine, owner }: ContextPromise, partnerName: string) =>
  mine
    ? m.dm_context_promise_yours()
    : m.dm_context_promise_theirs({ name: partnerName || owner.shortName });

export const promiseProbableOwnerLabel = ({ mine, owner }: ContextPromise, partnerName: string) =>
  mine
    ? m.dm_context_promise_probably_yours()
    : m.dm_context_promise_probably_theirs({ name: partnerName || owner.shortName });

interface PromiseLineProps {
  readonly glyph: LucideIcon;
  readonly label: string;
  readonly pastDue: boolean;
}

const PromiseLine = ({ glyph, label, pastDue }: PromiseLineProps) => {
  const scheme = useResolvedScheme();
  const theme = useTheme();

  return (
    <View className="min-w-0 flex-row items-center gap-1">
      <Icon
        icon={glyph}
        size={LINE_GLYPH_SIZE}
        tone="secondary"
        color={
          pastDue
            ? phaseToneColor({ phase: "waiting", scheme, mutedForeground: theme.mutedForeground })
            : undefined
        }
      />
      <Text
        numberOfLines={1}
        className={cn(
          "min-w-0 shrink text-xs leading-4",
          pastDue ? "text-foreground/80" : "text-muted-foreground",
        )}
      >
        {label}
      </Text>
    </View>
  );
};

interface MachineLineProps {
  readonly promise: ContextPromise;
  readonly change: PromiseMachineChange;
  readonly nowMs: number;
  readonly onWhy: (change: PromiseMachineChange) => void;
}

const MachineLine = ({ promise, change, nowMs, onWhy }: MachineLineProps) => {
  const moved = change.kind === "moved";
  const dueLabel = moved ? promiseDueLabel(promise.dueAt, nowMs) : null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint={m.dm_extras_promise_why_label()}
      hitSlop={LINE_HIT_SLOP}
      onPress={() => onWhy(change)}
      className="min-w-0 self-start active:opacity-70"
      testID="dmContextPromiseWhy"
    >
      <PromiseLine
        glyph={moved ? CalendarClock : PROMISE_GLYPHS[promise.state]}
        label={dueLabel ?? promiseMachineLabel({ change, dueAt: promise.dueAt, now: nowMs })}
        pastDue={moved && isPromisePastDue(promise.dueAt, nowMs)}
      />
    </Pressable>
  );
};

interface DueLineProps {
  readonly dueAt: number | null;
  readonly nowMs: number;
}

const DueLine = ({ dueAt, nowMs }: DueLineProps) => {
  const label = promiseDueLabel(dueAt, nowMs);

  if (label === null) return null;

  return (
    <PromiseLine glyph={CalendarClock} label={label} pastDue={isPromisePastDue(dueAt, nowMs)} />
  );
};

interface PromiseLineForProps {
  readonly promise: ContextPromise;
  readonly change: PromiseMachineChange | null;
  readonly nowMs: number;
  readonly onWhy: (change: PromiseMachineChange) => void;
}

const PromiseLineFor = ({ promise, change, nowMs, onWhy }: PromiseLineForProps) =>
  change === null ? (
    <DueLine dueAt={promise.dueAt} nowMs={nowMs} />
  ) : (
    <MachineLine promise={promise} change={change} nowMs={nowMs} onWhy={onWhy} />
  );

interface ProbableOwnerProps {
  readonly promise: ContextPromise;
  readonly partnerName: string;
  readonly separated: boolean;
}

const ProbableOwner = ({ promise, partnerName, separated }: ProbableOwnerProps) => (
  <>
    <Text
      numberOfLines={1}
      className="min-w-0 shrink text-xs leading-4 text-muted-foreground"
      testID="dmContextPromiseProbable"
    >
      {promiseProbableOwnerLabel(promise, partnerName)}
    </Text>
    {separated ? (
      <Text
        importantForAccessibility="no"
        accessibilityElementsHidden
        className="text-xs leading-4 text-muted-foreground"
      >
        ·
      </Text>
    ) : null}
  </>
);

export interface PromiseRowBodyProps {
  readonly promise: ContextPromise;
  readonly change: PromiseMachineChange | null;
  readonly partnerName: string;
  readonly nowMs: number;
  readonly onOpen?: () => void;
  readonly onWhy: (change: PromiseMachineChange) => void;
}

export const PromiseRowBody = ({
  promise,
  change,
  partnerName,
  nowMs,
  onOpen,
  onWhy,
}: PromiseRowBodyProps) => (
  <View className="min-w-0 flex-1 flex-row items-start gap-1.5">
    <View className="h-5 justify-center">
      <ChatActorAvatar identity={promise.owner.identity} size={OWNER_SIZE} />
    </View>
    <View className="min-w-0 flex-1 gap-0.5">
      <Pressable
        accessibilityRole={onOpen === undefined ? undefined : "link"}
        accessibilityLabel={`${promiseOwnerLabel(promise, partnerName)}: ${promise.text}`}
        disabled={onOpen === undefined}
        onPress={onOpen}
        className="min-w-0 active:opacity-70"
      >
        <MachineText
          text={promise.text}
          numberOfLines={TEXT_LINES}
          announce={false}
          className={cn("text-[13px] leading-5", MACHINE_TITLE_TONE)}
        />
      </Pressable>
      {promise.probable ? (
        <View className="min-w-0 flex-row items-center gap-1">
          <ProbableOwner
            promise={promise}
            partnerName={partnerName}
            separated={change !== null || promiseDueLabel(promise.dueAt, nowMs) !== null}
          />
          <PromiseLineFor promise={promise} change={change} nowMs={nowMs} onWhy={onWhy} />
        </View>
      ) : (
        <PromiseLineFor promise={promise} change={change} nowMs={nowMs} onWhy={onWhy} />
      )}
    </View>
  </View>
);
