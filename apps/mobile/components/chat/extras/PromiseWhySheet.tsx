import type { ChatPromise, PromiseMachineChange } from "@/components/chat/model/promises";
import type { CitedMessage } from "@/components/chat/model/types";
import { m } from "@reintersect/copy/messages";
import { cn, Text } from "@reintersect/ui-react-native";
import { ArrowUpRight } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { ChatActorAvatar } from "@/components/chat/rows/ChatActorAvatar";
import { GlassSheet } from "@/components/native/GlassSheet";
import { Icon } from "@/components/native/Icon";
import { compactTime } from "@/components/posts/compactTime";
import { PROMISE_GLYPHS } from "./promiseChipParts";
import { promiseMachineLabel, promiseRemovalReason } from "./promiseLabels";
import { usePromiseCited } from "./usePromiseCited";

const CITED_AVATAR_SIZE = 16;
const META_CLASS = "font-medium text-[11px] text-muted-foreground leading-4";

export interface PromiseWhyRequest {
  readonly key: number;
  readonly promise: ChatPromise;
  readonly change: PromiseMachineChange;
}

interface WhySummaryProps {
  readonly promise: ChatPromise;
  readonly change: PromiseMachineChange;
  readonly now: number;
}

const WhySummary = ({ promise, change, now }: WhySummaryProps) => (
  <View className="min-w-0 gap-1" testID={`promiseWhy-${change.kind}`}>
    <View className="min-w-0 flex-row items-start justify-between gap-x-3">
      <View className="min-w-0 shrink flex-row items-start gap-1.5">
        <View className="mt-[3px]">
          <Icon icon={PROMISE_GLYPHS[promise.state]} size={14} tone="secondary" />
        </View>
        <Text className="shrink font-medium text-[13px] text-foreground leading-5">
          {promiseMachineLabel({ change, dueAt: promise.dueAt, now })}
        </Text>
      </View>
      <Text className={cn(META_CLASS, "mt-0.5 shrink-0 tabular-nums")}>
        {compactTime(change.at, now)}
      </Text>
    </View>
    <Text numberOfLines={3} className="pl-5 text-[13px] text-muted-foreground leading-5">
      {promise.text}
    </Text>
    {change.kind === "removed" ? (
      <Text className="pl-5 text-muted-foreground text-xs leading-4">
        {promiseRemovalReason(change.reason)}
      </Text>
    ) : null}
  </View>
);

interface WhyCitedProps {
  readonly cited: CitedMessage;
  readonly now: number;
  readonly onJump?: () => void;
}

const WhyCited = ({ cited, now, onJump }: WhyCitedProps) => (
  <View className="min-w-0 gap-2">
    <View className="border-border border-l-2 pl-2.5">
      <Text numberOfLines={4} className="text-[13px] text-foreground/90 leading-[19px]">
        {cited.snippet}
      </Text>
    </View>
    <View className="min-w-0 flex-row items-center gap-1 pl-3">
      <ChatActorAvatar identity={cited.author.identity} size={CITED_AVATAR_SIZE} />
      <Text numberOfLines={1} className={cn(META_CLASS, "ml-0.5 shrink text-foreground/80")}>
        {cited.author.name}
      </Text>
      <Text importantForAccessibility="no" accessibilityElementsHidden className={META_CLASS}>
        ·
      </Text>
      <Text className={cn(META_CLASS, "tabular-nums")}>{compactTime(cited.at, now)}</Text>
      {onJump === undefined ? null : (
        <Pressable
          accessibilityRole="button"
          hitSlop={8}
          onPress={onJump}
          className="-my-1 ml-auto h-6 shrink-0 flex-row items-center gap-0.5 rounded-md px-1.5 active:bg-muted"
          testID="promiseWhyJump"
        >
          <Text className={cn(META_CLASS, "text-foreground/80")}>{m.circle_chat_why_jump()}</Text>
          <Icon icon={ArrowUpRight} size={12} tone="secondary" />
        </Pressable>
      )}
    </View>
  </View>
);

interface WhyBodyProps {
  readonly request: PromiseWhyRequest;
  readonly now: number;
  readonly onJump?: (messageId: string) => void;
  readonly onDismiss: () => void;
}

const WhyBody = ({ request, now, onJump, onDismiss }: WhyBodyProps) => {
  const [open, setOpen] = useState(true);
  const cited = usePromiseCited(request.change.cited);
  const close = () => setOpen(false);

  const jump =
    onJump === undefined || cited === null
      ? undefined
      : () => {
          close();
          onJump(cited.messageId);
        };

  return (
    <GlassSheet open={open} onClose={close} onDismiss={onDismiss} testID="promiseWhySheet">
      <View aria-label={m.dm_extras_promise_why_label()} className="px-2 pt-2 pb-6">
        <View className="gap-3 p-3">
          <WhySummary promise={request.promise} change={request.change} now={now} />
          {cited === null ? null : <WhyCited cited={cited} now={now} onJump={jump} />}
        </View>
      </View>
    </GlassSheet>
  );
};

export interface PromiseWhySheetProps {
  readonly request: PromiseWhyRequest | null;
  readonly now: number;
  readonly onJump?: (messageId: string) => void;
  readonly onDismiss: () => void;
}

export const PromiseWhySheet = ({ request, now, onJump, onDismiss }: PromiseWhySheetProps) =>
  request === null ? null : (
    <WhyBody key={request.key} request={request} now={now} onJump={onJump} onDismiss={onDismiss} />
  );
