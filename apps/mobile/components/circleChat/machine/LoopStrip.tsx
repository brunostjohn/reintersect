import type { LoopStripKind } from "@/components/chat/model/cardTypes";
import type { ChatFocus } from "./types";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { queries } from "@reintersect/zero";
import { Array } from "effect";
import { X } from "lucide-react-native";
import { memo } from "react";
import { Pressable, ScrollView, View } from "react-native";
import Animated, { Keyframe, ReduceMotion } from "react-native-reanimated";
import { loopStripCounts, loopStripKinds } from "@/components/chat/model/cardRows";
import { GlassSurface } from "@/components/GlassButton";
import { Icon } from "@/components/native/Icon";
import { CHAT_TOP_EDGE_EFFECT } from "@/components/native/scrollEdge";
import { haptics } from "@/lib/haptics";
import { useMyMemberId } from "@/lib/member";
import { ScrollEdgeEffect } from "@/modules/scroll-edge-effect";
import { LoopStripChip } from "./LoopStripChip";
import { focusesExactly, hideLoopStrip, useLoopStripHidden } from "./loopStripState";
import { MACHINE_EASE } from "./machineMotion";
import { useFocusedConversations } from "./useChatFocus";

const STRIP_RADIUS = 18;
const STRIP_ZOOM_MS = 160;
const STRIP_PADDING_Y = 8;
const STRIP_CAPSULE_HEIGHT = 36;

export const LOOP_STRIP_HEIGHT = STRIP_CAPSULE_HEIGHT + 2 * STRIP_PADDING_Y;

const STRIP_ROW = { height: LOOP_STRIP_HEIGHT, paddingVertical: STRIP_PADDING_Y } as const;
const STRIP_ORIGIN = { transformOrigin: "left" } as const;
const STRIP_CAPSULE = { flexShrink: 1, minWidth: 0 } as const;
const STRIP_GLASS = { height: STRIP_CAPSULE_HEIGHT } as const;
const CHIP_SCROLLER = { flexGrow: 0 } as const;

const STRIP_ENTER = new Keyframe({
  0: { transform: [{ scale: 0 }] },
  100: { transform: [{ scale: 1 }], easing: MACHINE_EASE },
})
  .duration(STRIP_ZOOM_MS)
  .reduceMotion(ReduceMotion.System);

const STRIP_EXIT = new Keyframe({
  0: { transform: [{ scale: 1 }] },
  100: { transform: [{ scale: 0 }], easing: MACHINE_EASE },
})
  .duration(STRIP_ZOOM_MS)
  .reduceMotion(ReduceMotion.System);

export interface LoopStripProps {
  teamId: string;
  since: number | null;
  focus: ChatFocus;
  top?: number;
}

const LoopStripView = ({ teamId, since, focus, top = 0 }: LoopStripProps) => {
  const viewerId = useMyMemberId();
  const hidden = useLoopStripHidden(teamId);
  const focused = useFocusedConversations(focus);
  const [rows] = useQuery(since !== null && queries.circleChat.catchUp({ teamId, since }));
  const counts = since === null ? null : loopStripCounts({ rows: rows ?? [], since, viewerId });
  const kinds = counts === null ? [] : loopStripKinds(counts);
  const visible = counts !== null && kinds.length > 0 && !hidden;

  if (!visible || counts === null) return null;

  const idsOf = (kind: LoopStripKind) => counts.conversationIds[kind];
  const pressed = (kind: LoopStripKind) => focusesExactly(focused, idsOf(kind));

  const toggle = (kind: LoopStripKind) => {
    haptics.select();
    if (pressed(kind)) {
      focus.clear();
      return;
    }

    focus.focus(idsOf(kind), "loop_strip");
  };

  const hide = () => {
    haptics.select();
    if (Array.some(kinds, pressed)) focus.clear();

    hideLoopStrip(teamId);
  };

  return (
    <Animated.View
      entering={STRIP_ENTER}
      exiting={STRIP_EXIT}
      pointerEvents="box-none"
      className="absolute inset-x-0"
      style={[STRIP_ORIGIN, { top }]}
      testID="loopStrip"
    >
      <ScrollEdgeEffect edge="top" effect={CHAT_TOP_EDGE_EFFECT} floating pointerEvents="box-none">
        <View pointerEvents="box-none" className="flex-row px-4" style={STRIP_ROW}>
          <View style={STRIP_CAPSULE}>
            <GlassSurface radius={STRIP_RADIUS} style={STRIP_GLASS}>
              <View
                accessibilityRole="toolbar"
                accessibilityLabel={m.circle_chat_machine_loop_label()}
                accessibilityHint={m.circle_chat_machine_loop_since()}
                className="flex-row items-center gap-0.5 p-1"
              >
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  style={CHIP_SCROLLER}
                  className="min-w-0 shrink"
                  contentContainerClassName="items-center gap-0.5"
                >
                  {kinds.map((kind) => (
                    <LoopStripChip
                      key={kind}
                      kind={kind}
                      count={counts.counts[kind]}
                      pressed={pressed(kind)}
                      onPress={() => toggle(kind)}
                    />
                  ))}
                </ScrollView>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={m.circle_chat_machine_loop_hide()}
                  hitSlop={8}
                  onPress={hide}
                  className="-ml-2 size-7 shrink-0 items-center justify-center rounded-full active:bg-muted"
                  testID="loopStripHide"
                >
                  <Icon icon={X} size={14} />
                </Pressable>
              </View>
            </GlassSurface>
          </View>
        </View>
      </ScrollEdgeEffect>
    </Animated.View>
  );
};

export const LoopStrip = memo(LoopStripView);
