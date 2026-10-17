import type { OffRecordToggle } from "./useOffRecordToggle";
import { m } from "@reintersect/copy/messages";
import { Ellipsis } from "lucide-react-native";
import { ControlButton } from "@/components/calls/stage/ControlButton";
import { NativeDropdown } from "@/components/menus/NativeDropdown";

export const OFF_RECORD_MENU_SIZE = 40;

export interface OffRecordMenuProps {
  offRecord: OffRecordToggle;
}

export const OffRecordMenu = ({ offRecord }: OffRecordMenuProps) => (
  <NativeDropdown
    items={[
      {
        label: offRecord.off ? m.calls_stage_on_record_go() : m.calls_stage_off_record_go(),
        subtitle: offRecord.off
          ? m.calls_stage_on_record_go_hint()
          : m.calls_stage_off_record_go_hint(),
        disabled: offRecord.pending,
        onPress: () => void offRecord.toggle(),
      },
    ]}
  >
    <ControlButton icon={Ellipsis} label={m.calls_stage_more()} size={OFF_RECORD_MENU_SIZE} />
  </NativeDropdown>
);
