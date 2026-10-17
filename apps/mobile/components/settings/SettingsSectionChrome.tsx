import type { CardSectionItem } from "@/components/lists/types";
import { View } from "react-native";
import { SettingsFooter, SettingsGroupLabel, SettingsSectionLabel } from "./SettingsScaffold";

export type SettingsSectionChromeItem = Exclude<CardSectionItem<unknown>, { kind: "row" }>;

export interface SettingsSectionChromeProps {
  item: SettingsSectionChromeItem;
  variant?: "group" | "section";
}

export const SettingsSectionChrome = ({ item, variant = "group" }: SettingsSectionChromeProps) => {
  if (item.kind === "gap") return <View className="h-8" />;
  if (item.kind === "footer") return <SettingsFooter>{item.text}</SettingsFooter>;
  if (variant === "section") return <SettingsSectionLabel>{item.title}</SettingsSectionLabel>;

  return <SettingsGroupLabel>{item.title}</SettingsGroupLabel>;
};
