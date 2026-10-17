import type { LucideIcon } from "lucide-react-native";
import type { CircleChatView } from "@/components/circleChat/circleChatViews";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import {
  Blocks,
  CircleAlert,
  MessagesSquare,
  Rows3,
  SquareKanban,
  Table2,
} from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { SettingsButton } from "@/components/settings/SettingsButton";

const ICON_SIZE = 20;

interface ViewMessageAction {
  readonly label: string;
  readonly onPress: () => void;
}

export interface ViewMessageProps {
  icon?: LucideIcon;
  title?: string;
  body?: string | null;
  action?: ViewMessageAction;
  testID?: string;
}

export const ViewMessage = ({ icon, title, body, action, testID }: ViewMessageProps) => (
  <View testID={testID} className="items-center gap-2 px-6 py-16">
    {icon === undefined ? null : (
      <View className="mb-1">
        <Icon icon={icon} size={ICON_SIZE} tone="secondary" />
      </View>
    )}
    {title === undefined ? null : (
      <Text className="text-center font-medium text-foreground text-sm">{title}</Text>
    )}
    {body ? (
      <Text className="max-w-sm text-center text-[13px] text-muted-foreground leading-5">
        {body}
      </Text>
    ) : null}
    {action === undefined ? null : (
      <SettingsButton label={action.label} size="sm" className="mt-2" onPress={action.onPress} />
    )}
  </View>
);

const VIEW_ICONS: Record<CircleChatView, LucideIcon> = {
  chat: MessagesSquare,
  conversations: Rows3,
  board: SquareKanban,
  table: Table2,
  apps: Blocks,
};

const VIEW_PLACEHOLDERS: Record<CircleChatView, { label: () => string; body: () => string }> = {
  chat: { label: m.circle_chat_shell_nav_chat, body: m.circle_chat_shell_placeholder_chat },
  conversations: {
    label: m.circle_chat_shell_nav_conversations,
    body: m.circle_chat_shell_placeholder_conversations,
  },
  board: { label: m.circle_chat_shell_nav_board, body: m.circle_chat_shell_placeholder_board },
  table: { label: m.circle_chat_shell_nav_table, body: m.circle_chat_shell_placeholder_table },
  apps: { label: m.circles_apps_label, body: m.circles_apps_empty },
};

export interface CircleViewPlaceholderProps {
  view: CircleChatView;
}

export const CircleViewPlaceholder = ({ view }: CircleViewPlaceholderProps) => (
  <ViewMessage
    testID="circleViewPlaceholder"
    icon={VIEW_ICONS[view]}
    title={VIEW_PLACEHOLDERS[view].label()}
    body={VIEW_PLACEHOLDERS[view].body()}
  />
);

export interface ViewLoadErrorProps {
  message: string;
  onRetry: () => void;
}

export const ViewLoadError = ({ message, onRetry }: ViewLoadErrorProps) => (
  <ViewMessage
    testID="viewLoadError"
    icon={CircleAlert}
    body={message}
    action={{ label: m.common_actions_retry(), onPress: onRetry }}
  />
);
