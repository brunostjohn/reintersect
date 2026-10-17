import type { ContextCircle, ContextMemory, ContextOpen } from "./types";
import { Text } from "@reintersect/ui-react-native";
import { MachineText } from "@/components/circleChat/machine/MachineText";
import { ConnectPeerLogo } from "@/components/connect/ConnectPeerLogo";
import { ContextRow } from "./ContextRow";

const PEER_LOGO_SIZE = 16;

export interface SharedCircleRowProps {
  readonly circle: ContextCircle;
  readonly onOpen: ContextOpen;
}

export const SharedCircleRow = ({ circle, onOpen }: SharedCircleRowProps) => (
  <ContextRow
    title={circle.name}
    onPress={() => onOpen(circle.href)}
    leading={
      circle.counterpart === null ? (
        <Text
          importantForAccessibility="no"
          accessibilityElementsHidden
          className="text-[13px] leading-4"
        >
          {circle.emoji}
        </Text>
      ) : (
        <ConnectPeerLogo
          id={circle.counterpart.id}
          organizationId={circle.counterpart.organizationId}
          name={circle.counterpart.displayName}
          avatarUrl={circle.counterpart.avatarUrl}
          size={PEER_LOGO_SIZE}
        />
      )
    }
  />
);

export const PairMemoryRow = ({ memory }: { readonly memory: ContextMemory }) => (
  <MachineText text={memory.text} announce={false} className="py-1 text-[13px] leading-5" />
);
