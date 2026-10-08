import type { JSONContent } from "@tiptap/core";
import type { ReactNode } from "react";
import type { Post } from "@/components/posts/postContext";
import { m } from "@reintersect/copy/messages";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic";
import { TiptapContent } from "@reintersect/tiptap/react-native";
import { cn, Text } from "@reintersect/ui-react-native";
import { Option, Schema } from "effect";
import { Gavel } from "lucide-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { Icon } from "@/components/native/Icon";
import { DecisionDocument } from "@/components/posts/DecisionDocument";
import { DecisionResources } from "@/components/posts/DecisionResources";
import { useTimestamp } from "@/hooks/useTimestamp";
import { memberDisplayName } from "@/lib/people";

export type DecisionRecord = NonNullable<Post["currentDecision"]>;

const VISIBLE_FACES = 2;

const resolverName = (decision: DecisionRecord) =>
  decision.resolvedById === null
    ? m.circles_former_member()
    : memberDisplayName(decision.resolvedBy?.user);

const Faces = ({ participants }: { participants: DecisionRecord["participants"] }) => {
  const overflow = participants.length - VISIBLE_FACES;

  return (
    <View className="shrink-0 flex-row items-center">
      {participants.slice(0, VISIBLE_FACES).map((participant, index) => (
        <View
          key={participant.memberId}
          className={cn("rounded-full border-2 border-card", index > 0 && "-ml-1.5")}
        >
          <AvatarWrapper memberId={participant.memberId} className="size-5" />
        </View>
      ))}
      {overflow > 0 ? (
        <View className="-ml-1.5 size-6 items-center justify-center rounded-full border-2 border-card bg-muted">
          <Text className="font-medium text-[11px] text-muted-foreground tabular-nums">
            {`+${overflow}`}
          </Text>
        </View>
      ) : null}
    </View>
  );
};

const Strong = ({ children }: { children: string }) => (
  <Text className="text-[12.5px] text-foreground/90">{children}</Text>
);

export interface DecisionFooterProps {
  decision: DecisionRecord;
  className?: string;
}

export const DecisionFooter = ({ decision, className = "mt-4" }: DecisionFooterProps) => {
  const time = useTimestamp(decision.createdAt);
  const [noteOpen, setNoteOpen] = useState(false);
  const replies = decision.sourceRun?.commentCountAtResolve;
  const note = Option.flatMap(
    Option.fromNullable(decision.sourceRun?.resolutionNote),
    Schema.decodeUnknownOption(JsonContentSchema),
  );
  const contributors = decision.participants.length;

  return (
    <View testID="decisionFooter" className={cn("border-border/70 border-t", className)}>
      <View className="min-w-0 flex-row items-center gap-2.5 py-3">
        {contributors > 0 ? <Faces participants={decision.participants} /> : null}
        <View className="min-w-0 flex-1 gap-1">
          {replies === undefined ? null : (
            <Text numberOfLines={1} className="text-[12.5px] text-muted-foreground tabular-nums">
              {`${m.circles_decision_footer_based_on()} `}
              <Strong>{m.common_counts_replies({ count: replies })}</Strong>
              {contributors > 0 ? ` ${m.circles_decision_footer_from()} ` : null}
              {contributors > 0 ? (
                <Strong>{m.circles_decision_footer_contributors({ count: contributors })}</Strong>
              ) : null}
            </Text>
          )}
          <View className="min-w-0 flex-row flex-wrap items-center gap-x-1">
            <Text numberOfLines={1} className="text-[12.5px] text-muted-foreground tabular-nums">
              {`${m.circles_decision_footer_resolved_by()} `}
              <Strong>{resolverName(decision)}</Strong>
              {` ${time}`}
            </Text>
            {Option.isSome(note) ? (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: noteOpen }}
                onPress={() => setNoteOpen(!noteOpen)}
                hitSlop={{ bottom: 14, left: 6, right: 8, top: 14 }}
                className="active:opacity-60"
              >
                <Text className="text-[12.5px] text-muted-foreground">
                  {m.circles_decision_footer_with_note()}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </View>
      {noteOpen && Option.isSome(note) ? (
        <View className="pt-1 pb-3">
          <TiptapContent
            content={note.value as JSONContent}
            textClassName="text-[13px] text-muted-foreground leading-5"
          />
        </View>
      ) : null}
    </View>
  );
};

export interface DecisionContentProps {
  decision: DecisionRecord;
  actions?: ReactNode;
  superseded?: boolean;
  footer?: boolean;
}

export const DecisionContent = ({
  decision,
  actions,
  superseded = false,
  footer = true,
}: DecisionContentProps) => {
  const document = Schema.decodeUnknownOption(JsonContentSchema)(decision.document);

  return (
    <View>
      <View className="min-h-4 flex-row items-center gap-2">
        <Icon icon={Gavel} size={14} tone="secondary" />
        <Text className="flex-1 font-semibold text-[11px] text-muted-foreground uppercase leading-4 tracking-[0.88px]">
          {m.common_labels_decision()}
        </Text>
        {actions}
      </View>
      <Text
        testID="decisionTitle"
        accessibilityRole="header"
        className={cn(
          "mt-2.5 font-semibold text-[17px] leading-[23px] tracking-[-0.3px]",
          superseded ? "text-foreground/75" : "text-foreground",
        )}
      >
        {decision.titleText}
      </Text>
      {Option.match(document, {
        onNone: () => (
          <Text className="mt-2 text-muted-foreground text-sm">
            {m.circles_decision_viewer_unavailable()}
          </Text>
        ),
        onSome: (content) => (
          <DecisionDocument content={content as JSONContent} superseded={superseded} />
        ),
      })}
      <DecisionResources decision={decision} />
      {footer ? <DecisionFooter decision={decision} /> : null}
    </View>
  );
};
