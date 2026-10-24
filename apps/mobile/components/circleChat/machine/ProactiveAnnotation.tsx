import type { ChatNeighbour } from "@/components/chat/model/chatGrouping";
import type { ChatMessageRow, ProactiveMessage } from "@/components/chat/model/types";
import type { ChatRowFlash } from "@/components/chat/rows/types";
import type { MachineActions } from "./types";
import { m } from "@reintersect/copy/messages";
import { TiptapContent } from "@reintersect/tiptap/react-native";
import { cn, Text } from "@reintersect/ui-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import Animated from "react-native-reanimated";
import { BlockRow } from "@/components/blocks/host/rowHost";
import { ChatRowFlashOverlay } from "@/components/chat/rows/ChatRowFlashOverlay";
import { useListRowKey } from "@/lib/lists/listRowKey";
import { MachineText } from "./MachineText";
import { nudgeReveal } from "./machineMotion";
import {
  annotationBodyInset,
  annotationCitations,
  plainTextNote,
  proactiveAnchor,
  proactiveDisplay,
} from "./machineRows";
import { ProactiveCitation } from "./ProactiveCitation";
import { ProactiveFeedback } from "./ProactiveFeedback";

const HOOK_STROKE = 1.5;
const HOOK_RADIUS = 6;
const HOOK_STYLE = {
  borderBottomLeftRadius: HOOK_RADIUS,
  borderBottomWidth: HOOK_STROKE,
  borderLeftWidth: HOOK_STROKE,
};
const FOLD_TEXT_CLASS = "font-sans text-[12px] text-muted-foreground leading-5";
const NOTE_TEXT_CLASS = "font-sans text-[13px] text-muted-foreground leading-5";

export interface ProactiveAnnotationProps {
  row: ChatMessageRow;
  proactive: ProactiveMessage;
  previous: ChatNeighbour;
  flash: ChatRowFlash | null;
  actions: MachineActions;
}

export const ProactiveAnnotation = ({
  row,
  proactive,
  previous,
  flash,
  actions,
}: ProactiveAnnotationProps) => {
  const [unfolded, setUnfolded] = useState(false);
  const rowKey = useListRowKey();
  const anchor = proactiveAnchor({ row, previous });
  const hooked = anchor !== null;
  const folded = proactiveDisplay(proactive) === "folded" && !unfolded;
  const citations = annotationCitations({ proactive, anchor, conversation: row.conversation });
  const richContent = plainTextNote(row.content) ? null : row.content;

  return (
    <View
      className={cn("px-4 pb-1", hooked ? "pt-1" : "pt-2")}
      testID={`proactiveAnnotation-${row.messageId}`}
    >
      <ChatRowFlashOverlay flash={flash} />
      <View className={cn("relative ml-11 max-w-xl", hooked && "pl-5")}>
        {hooked ? (
          <View
            pointerEvents="none"
            className="absolute -top-1 left-0 size-3.5 border-muted-foreground/30"
            style={HOOK_STYLE}
            testID="proactiveHook"
          />
        ) : null}
        {folded ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={m.circle_chat_machine_proactive_show()}
            accessibilityState={{ expanded: false }}
            onPress={() => setUnfolded(true)}
            className="min-w-0 flex-row items-center gap-1.5 active:opacity-70"
            testID="proactiveFold"
          >
            <Text numberOfLines={1} className={cn("shrink-0 font-medium", FOLD_TEXT_CLASS)}>
              {row.author.name}
            </Text>
            <Text className={FOLD_TEXT_CLASS}>·</Text>
            <Text numberOfLines={1} className={cn("min-w-0 shrink", FOLD_TEXT_CLASS)}>
              {row.plainText}
            </Text>
          </Pressable>
        ) : (
          <Animated.View entering={unfolded ? nudgeReveal : undefined} testID="proactiveMessage">
            <View className="min-w-0 flex-row items-start gap-2">
              <View className="min-w-0 flex-1">
                {richContent === null ? (
                  <MachineText text={row.plainText} className="text-[13px] leading-5" />
                ) : (
                  <BlockRow
                    rowKey={rowKey}
                    inset={annotationBodyInset({ proactive, hooked })}
                    blocks={row.integrationBlocks}
                  >
                    <Text className="sr-only">{`${m.circle_chat_machine_written()}:`}</Text>
                    <TiptapContent content={richContent} textClassName={NOTE_TEXT_CLASS} />
                  </BlockRow>
                )}
              </View>
              <ProactiveFeedback teamId={actions.teamId} proactive={proactive} />
            </View>
            {citations.length > 0 ? (
              <View
                accessibilityLabel={m.circle_chat_machine_proactive_sources()}
                className="mt-1 min-w-0 items-start"
              >
                {citations.map((citation) => (
                  <ProactiveCitation key={citation.key} citation={citation} actions={actions} />
                ))}
              </View>
            ) : null}
          </Animated.View>
        )}
      </View>
    </View>
  );
};
