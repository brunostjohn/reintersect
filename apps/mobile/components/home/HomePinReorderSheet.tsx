import type { ReorderRow } from "@/components/home/FavouriteReorderList";
import type { PinStep } from "@/components/home/pinReorder";
import type { PinMove } from "@/components/home/usePinMoves";
import { m } from "@reintersect/copy/messages";
import { Option } from "effect";
import { ScrollView } from "react-native";
import { FavouriteReorderList } from "@/components/home/FavouriteReorderList";
import { pinStepMove } from "@/components/home/pinReorder";
import { NativeSheet } from "@/components/native/NativeSheet";

export interface HomePinReorderSheetProps {
  visible: boolean;
  rows: ReadonlyArray<ReorderRow>;
  onMove: (move: PinMove) => void;
  onClose: () => void;
}

export const HomePinReorderSheet = ({
  visible,
  rows,
  onMove,
  onClose,
}: HomePinReorderSheetProps) => {
  const ids = rows.map(({ id }) => id);

  const step = (id: string, direction: PinStep) => {
    const target = pinStepMove({ ids, id, direction });

    if (Option.isSome(target)) onMove({ id, ...target.value, method: "menu" });
  };

  return (
    <NativeSheet
      visible={visible}
      onClose={onClose}
      title={m.mobile_home_pins_reorder()}
      confirm={{
        label: m.common_actions_done(),
        onPress: onClose,
        testID: "homePinReorderDone",
        variant: "plain",
      }}
    >
      <ScrollView contentContainerClassName="pt-4 pb-12">
        <FavouriteReorderList
          testID="homePinReorder"
          surface="elevated"
          rows={rows}
          onMove={(move) => onMove({ ...move, method: "drag" })}
          onStep={step}
        />
      </ScrollView>
    </NativeSheet>
  );
};
