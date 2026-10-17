import type { AccessibilityActionEvent } from "react-native";
import type { NativeContextMenuItem } from "@/components/native/NativeContextMenu";
import { m } from "@reintersect/copy/messages";
import { ArrowUp, ListPlus, Square } from "lucide-react-native";
import { SEND_BUTTON_SIZE, SendButton } from "@/components/editor/SendButton";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";

const ALTERNATE_SEND_ACTION = "alternateSend";
const STOP_ICON_SIZE = 14;

interface AgentPromptSendControlProps {
  readonly canSend: boolean;
  readonly sending: boolean;
  readonly queued: boolean;
  readonly steerByDefault: boolean;
  readonly showStop: boolean;
  readonly stopping: boolean;
  readonly onSend: () => void;
  readonly onSteer?: () => void;
  readonly onStop: () => void;
}

export const AgentPromptSendControl = ({
  canSend,
  sending,
  queued,
  steerByDefault,
  showStop,
  stopping,
  onSend,
  onSteer,
  onStop,
}: AgentPromptSendControlProps) => {
  const steerable = queued && onSteer !== undefined;
  const steersByDefault = steerable && steerByDefault;
  const replyMenu = steerable && canSend;
  const steerItem = {
    label: m.mobile_agent_steer_current_reply(),
    icon: "send-horizontal",
    onPress: () => (onSteer ?? onSend)(),
  } satisfies NativeContextMenuItem;
  const queueItem = {
    label: m.mobile_agent_queue_for_later(),
    icon: "list",
    onPress: onSend,
  } satisfies NativeContextMenuItem;
  const [primary, alternate] = steersByDefault ? [steerItem, queueItem] : [queueItem, steerItem];
  const replyLabel = steersByDefault
    ? m.mobile_agent_send_steers_a11y()
    : m.mobile_agent_send_queues_a11y();
  const face = showStop
    ? {
        testID: "agentPromptStop",
        label: m.agents_composer_stop_generating(),
        icon: Square,
        iconSize: STOP_ICON_SIZE,
        filledIcon: true,
        disabled: stopping,
        busy: stopping,
        onPress: onStop,
      }
    : {
        testID: "agentPromptSend",
        label: queued ? replyLabel : m.common_actions_send(),
        icon: queued && !steersByDefault ? ListPlus : ArrowUp,
        disabled: !canSend,
        busy: sending,
        onPress: primary.onPress,
      };

  const runAlternate = ({ nativeEvent }: AccessibilityActionEvent) => {
    if (nativeEvent.actionName === ALTERNATE_SEND_ACTION) alternate.onPress();
  };

  return (
    <NativeContextMenu
      items={[alternate, primary]}
      disabled={!replyMenu}
      previewRadius={SEND_BUTTON_SIZE / 2}
    >
      <SendButton
        {...face}
        accessibilityActions={
          replyMenu ? [{ name: ALTERNATE_SEND_ACTION, label: alternate.label }] : undefined
        }
        onAccessibilityAction={runAlternate}
      />
    </NativeContextMenu>
  );
};
