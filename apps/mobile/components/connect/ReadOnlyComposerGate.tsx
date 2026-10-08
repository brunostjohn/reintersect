import type { ReactNode } from "react";
import { View } from "react-native";
import { ConnectedReadOnlyBanner } from "@/components/connect/ConnectedReadOnlyBanner";
import { useCircleConnectionState } from "@/components/connect/circleConnectionContext";

export interface ReadOnlyComposerGateProps {
  children: ReactNode;
}

export const ReadOnlyComposerGate = ({ children }: ReadOnlyComposerGateProps) => {
  const { identity, readOnly } = useCircleConnectionState();
  const counterpart = identity?.counterpart;

  if (!readOnly) return children;
  if (identity === undefined || counterpart === undefined) return null;

  return (
    <View className="rounded-xl bg-background">
      <ConnectedReadOnlyBanner connection={{ ...identity, counterpart }} />
    </View>
  );
};
