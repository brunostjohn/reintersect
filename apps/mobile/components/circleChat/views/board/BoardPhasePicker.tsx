import type { BoardGroup, BoardPhase } from "./boardColumns";
import { m } from "@reintersect/copy/messages";
import { ScrollView } from "react-native";
import { phaseLabel } from "@/components/chat/rows/statusChipLabel";
import { StatusGlyph } from "@/components/circleChat/views/shared/ViewGlyphs";
import { ViewPill } from "@/components/circleChat/views/shared/ViewPill";

export interface BoardPhasePickerProps {
  groups: ReadonlyArray<BoardGroup>;
  phase: BoardPhase;
  onSelect: (phase: BoardPhase) => void;
}

export const BoardPhasePicker = ({ groups, phase, onSelect }: BoardPhasePickerProps) => (
  <ScrollView
    horizontal
    showsHorizontalScrollIndicator={false}
    accessibilityLabel={m.circle_chat_views_board_phase_picker()}
    contentContainerClassName="gap-1 px-3 py-2"
    className="bg-background"
    testID="boardPhasePicker"
  >
    {groups.map((group) => (
      <ViewPill
        key={group.phase}
        testID={`boardPhase-${group.phase}`}
        label={phaseLabel(group.phase)}
        trailing={String(group.count)}
        leading={<StatusGlyph phase={group.phase} />}
        selected={group.phase === phase}
        onPress={() => onSelect(group.phase)}
      />
    ))}
  </ScrollView>
);
