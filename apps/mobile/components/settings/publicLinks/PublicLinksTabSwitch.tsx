import type { SegmentedOption } from "@/components/native/SegmentedControl";
import type { PublicLinksTab } from "./types";
import { m } from "@reintersect/copy/messages";
import { cn } from "@reintersect/ui-react-native";
import { SegmentedControl } from "@/components/native/SegmentedControl";

export interface PublicLinksTabSwitchProps {
  tab: PublicLinksTab;
  onChange: (tab: PublicLinksTab) => void;
  className?: string;
}

export const PublicLinksTabSwitch = ({ tab, onChange, className }: PublicLinksTabSwitchProps) => {
  const options: ReadonlyArray<SegmentedOption<PublicLinksTab>> = [
    { value: "links", label: m.public_links_settings_tab_links() },
    { value: "recaps", label: m.public_links_settings_tab_recaps() },
  ];

  return (
    <SegmentedControl
      testID="publicLinksTabSwitch"
      className={cn("min-h-8", className)}
      options={options}
      selection={tab}
      onSelect={onChange}
    />
  );
};
