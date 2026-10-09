import type { PublicLinkState } from "@/hooks/publicLinks/usePublicLink";
import type { PublicLinkAccess } from "./types";
import { m } from "@reintersect/copy/messages";
import { Button, cn, Skeleton, Text } from "@reintersect/ui-react-native";
import {
  CircleAlert,
  Globe,
  Link,
  Link2Off,
  Lock,
  MessageSquareReply,
  RefreshCw,
  RotateCcw,
  Share,
} from "lucide-react-native";
import { useEffect } from "react";
import { AccessibilityInfo, ActivityIndicator, Switch, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { useStatusColor } from "@/hooks/useStatusColor";
import { useTheme } from "@/hooks/useTheme";
import { CopyFeedbackIcon } from "./CopyFeedbackIcon";
import { useCopyFeedback } from "./useCopyFeedback";

type Pending = PublicLinkState["pending"];

const GLYPH_SIZE = 16;

const GLASS_FIELD = "border-foreground/10 bg-foreground/5";

const ACTION = "min-h-11";

const ACCESS_GLYPH = { failed: CircleAlert, on: Globe, off: Lock };

export interface AccessRowProps {
  access: PublicLinkAccess;
  title: string;
  hint: string;
}

export const AccessRow = ({ access, title, hint }: AccessRowProps) => {
  const danger = useStatusColor("danger");

  useEffect(() => {
    if (access === "failed") AccessibilityInfo.announceForAccessibility(title);
  }, [access, title]);

  if (access === "loading") {
    return (
      <View
        accessibilityRole="progressbar"
        accessibilityState={{ busy: true }}
        className="flex-row gap-3"
      >
        <View className="h-5 justify-center">
          <Skeleton className="size-4 rounded-sm" />
        </View>
        <View className="min-w-0 flex-1 gap-1.5 py-0.5">
          <Skeleton className="h-4 w-36 max-w-full rounded-md" />
          <Skeleton className="h-3.5 w-56 max-w-full rounded-md" />
        </View>
      </View>
    );
  }

  return (
    <View className="flex-row gap-3">
      <View className="h-5 justify-center">
        <Icon
          icon={ACCESS_GLYPH[access]}
          size={GLYPH_SIZE}
          tone={access === "on" ? "label" : "secondary"}
          color={access === "failed" ? danger : undefined}
        />
      </View>
      <View className="min-w-0 flex-1 gap-0.5">
        <Text className="font-medium text-sm leading-5">{title}</Text>
        <Text className="text-[13px] text-muted-foreground leading-[18px]">{hint}</Text>
      </View>
    </View>
  );
};

export interface LinkFieldProps {
  url: string;
  pending: Pending;
  onCopy: () => Promise<boolean>;
  onShare: () => void;
}

export const LinkField = ({ url, pending, onCopy, onShare }: LinkFieldProps) => {
  const feedback = useCopyFeedback(url);

  return (
    <View className="gap-3">
      <View
        accessible
        accessibilityLabel={m.public_links_dialog_link_label()}
        accessibilityValue={{ text: url }}
        className={cn(
          "h-11 flex-row items-center rounded-md border px-3",
          GLASS_FIELD,
          pending === "update" && "opacity-50",
        )}
      >
        <Text
          testID="publicLinkUrl"
          selectable
          numberOfLines={1}
          className="min-w-0 flex-1 font-[Menlo] text-[14px] text-foreground"
        >
          {url}
        </Text>
      </View>
      <View className="flex-row gap-3">
        <Button
          testID="publicLinkCopy"
          variant="outline"
          size="sm"
          className={cn(ACTION, "flex-1")}
          disabled={pending === "update"}
          onPress={() => feedback.copy(onCopy)}
        >
          <CopyFeedbackIcon copied={feedback.copied} size={GLYPH_SIZE} />
          <Text>{m.common_actions_copy()}</Text>
        </Button>
        <Button
          testID="publicLinkShare"
          variant="outline"
          size="sm"
          className={cn(ACTION, "flex-1")}
          disabled={pending === "update"}
          onPress={onShare}
        >
          <Icon icon={Share} size={GLYPH_SIZE} tone="label" />
          <Text>{m.common_actions_share()}</Text>
        </Button>
      </View>
    </View>
  );
};

export interface RepliesRowProps {
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}

export const RepliesRow = ({ checked, disabled, onChange }: RepliesRowProps) => {
  const theme = useTheme();

  return (
    <View className="flex-row items-center gap-4">
      <View className="min-w-0 flex-1 flex-row gap-3">
        <View className="h-5 justify-center">
          <Icon icon={MessageSquareReply} size={GLYPH_SIZE} tone="secondary" />
        </View>
        <View className="min-w-0 flex-1 gap-0.5">
          <Text className="font-medium text-sm leading-5">
            {m.public_links_dialog_replies_label()}
          </Text>
          <Text className="text-[13px] text-muted-foreground leading-[18px]">
            {m.public_links_dialog_replies_hint()}
          </Text>
        </View>
      </View>
      <Switch
        testID="publicLinkReplies"
        value={checked}
        disabled={disabled}
        accessibilityLabel={m.public_links_dialog_replies_label()}
        accessibilityHint={m.public_links_dialog_replies_hint()}
        style={{ alignSelf: "center", opacity: disabled ? 0.4 : 1 }}
        trackColor={{ true: theme.primary }}
        thumbColor={checked ? theme.primaryForeground : undefined}
        onValueChange={onChange}
      />
    </View>
  );
};

interface UpdateButtonProps {
  testID: string;
  busy: boolean;
  disabled: boolean;
  onPress: () => void;
}

const UpdateButton = ({ testID, busy, disabled, onPress }: UpdateButtonProps) => {
  const theme = useTheme();

  return (
    <Button
      testID={testID}
      variant="outline"
      size="sm"
      className={ACTION}
      disabled={disabled}
      accessibilityLabel={busy ? m.public_links_dialog_updating() : undefined}
      accessibilityState={{ busy, disabled }}
      onPress={onPress}
    >
      {busy ? (
        <ActivityIndicator size="small" color={theme.foreground} />
      ) : (
        <Icon icon={RefreshCw} size={GLYPH_SIZE} tone="label" />
      )}
      <Text>{m.public_links_dialog_update()}</Text>
    </Button>
  );
};

export interface LinkFooterProps {
  line: string;
  confirmMessage: string | null;
  pending: Pending;
  onAsk: () => void;
  onCancel: () => void;
  onConfirm: () => void;
}

export const LinkFooter = ({
  line,
  confirmMessage,
  pending,
  onAsk,
  onCancel,
  onConfirm,
}: LinkFooterProps) => {
  useEffect(() => {
    if (confirmMessage !== null) AccessibilityInfo.announceForAccessibility(confirmMessage);
  }, [confirmMessage]);

  if (confirmMessage === null) {
    return (
      <View className="flex-row items-center gap-3">
        <Text className="min-w-0 flex-1 text-[13px] text-muted-foreground leading-[18px]">
          {line}
        </Text>
        <UpdateButton
          testID="publicLinkUpdate"
          busy={pending === "update"}
          disabled={pending !== null}
          onPress={onAsk}
        />
      </View>
    );
  }

  return (
    <View className="gap-3">
      <Text className="text-[13px] text-muted-foreground leading-[18px]">{confirmMessage}</Text>
      <View className="flex-row items-center justify-end gap-3">
        <Button
          testID="publicLinkCancelUpdate"
          variant="ghost"
          size="sm"
          className={ACTION}
          onPress={onCancel}
        >
          <Text>{m.common_actions_cancel()}</Text>
        </Button>
        <UpdateButton
          testID="publicLinkConfirmUpdate"
          busy={pending === "update"}
          disabled={false}
          onPress={onConfirm}
        />
      </View>
    </View>
  );
};

export interface CreateLinkButtonProps {
  pending: Pending;
  onPress: () => void;
}

export const CreateLinkButton = ({ pending, onPress }: CreateLinkButtonProps) => {
  const theme = useTheme();
  const busy = pending === "create";

  return (
    <Button
      testID="publicLinkCreate"
      variant="brand"
      disabled={busy}
      accessibilityLabel={busy ? m.public_links_dialog_creating() : undefined}
      accessibilityState={{ busy, disabled: busy }}
      onPress={onPress}
    >
      {busy ? (
        <ActivityIndicator color={theme.brandForeground} />
      ) : (
        <Icon icon={Link} size={GLYPH_SIZE} color={theme.brandForeground} />
      )}
      <Text>{m.public_links_dialog_create()}</Text>
    </Button>
  );
};

export interface StopSharingButtonProps {
  onPress: () => void;
}

export const StopSharingButton = ({ onPress }: StopSharingButtonProps) => {
  const danger = useStatusColor("danger");

  return (
    <Button
      testID="publicLinkStop"
      variant="outline"
      size="sm"
      className={ACTION}
      onPress={onPress}
    >
      <Icon icon={Link2Off} size={GLYPH_SIZE} color={danger} />
      <Text className="text-destructive dark:text-red-400">{m.public_links_dialog_stop()}</Text>
    </Button>
  );
};

export interface RetryButtonProps {
  onPress: () => void;
}

export const RetryButton = ({ onPress }: RetryButtonProps) => (
  <Button testID="publicLinkRetry" variant="outline" size="sm" className={ACTION} onPress={onPress}>
    <Icon icon={RotateCcw} size={GLYPH_SIZE} tone="label" />
    <Text>{m.common_actions_try_again()}</Text>
  </Button>
);
