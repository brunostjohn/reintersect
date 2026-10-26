import type { ReactElement, ReactNode } from "react";
import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { Check, X } from "lucide-react-native";
import { ActivityIndicator, Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";

export type ActivityDetailStatus = "loading" | "ready" | "missing" | "failed";

interface QueryDetails {
  readonly type: string;
}

export const detailStatus = (found: boolean, details: QueryDetails): ActivityDetailStatus => {
  if (found) return "ready";
  if (details.type === "error") return "failed";

  return details.type === "complete" ? "missing" : "loading";
};

export interface ActivityDetailFactProps {
  readonly lead?: ReactNode;
  readonly children: ReactNode;
}

export const ActivityDetailFact = ({ lead, children }: ActivityDetailFactProps) => (
  <View className="min-h-6 min-w-0 flex-row items-center gap-2">
    {lead === undefined ? null : (
      <View className="min-w-4 shrink-0 items-center justify-center">{lead}</View>
    )}
    <Text numberOfLines={2} className="min-w-0 shrink text-[13px] text-muted-foreground">
      {children}
    </Text>
  </View>
);

export interface ActivityDetailActionProps {
  readonly label: string;
  readonly testID: string;
  readonly primary?: boolean;
  readonly disabled?: boolean;
  readonly onPress: () => void;
}

export const ActivityDetailAction = ({
  label,
  testID,
  primary = false,
  disabled = false,
  onPress,
}: ActivityDetailActionProps) => (
  <Button
    testID={testID}
    variant={primary ? "brand" : "ghost"}
    size="sm"
    className="min-h-11 px-4"
    disabled={disabled}
    onPress={onPress}
  >
    <Text className="text-[15px]">{label}</Text>
  </Button>
);

export interface ActivityDetailFrameProps {
  readonly kind: string;
  readonly status: ActivityDetailStatus;
  readonly missing: string;
  readonly onRetry?: () => void;
  readonly statement?: string | null;
  readonly facts?: ReactNode;
  readonly context?: string | null;
  readonly handled?: string | null;
  readonly handledTone?: "done" | "declined";
  readonly handledLink?: { readonly label: string; readonly onPress: () => void } | null;
  readonly actions?: ReactElement | null;
  readonly children?: ReactNode;
}

export const ActivityDetailFrame = ({
  kind,
  status,
  missing,
  onRetry,
  statement = null,
  facts,
  context = null,
  handled = null,
  handledTone = "done",
  handledLink = null,
  actions = null,
  children,
}: ActivityDetailFrameProps) => {
  if (status === "failed") {
    return (
      <View testID="activityDetailFailed" accessibilityRole="alert" className="flex-row gap-2">
        <Text className="min-w-0 flex-1 self-center text-[13px] text-muted-foreground">
          {m.activity_detail_load_failed()}
        </Text>
        {onRetry === undefined ? null : (
          <Button variant="ghost" size="sm" className="min-h-11" onPress={onRetry}>
            <Text className="text-[13px]">{m.common_actions_try_again()}</Text>
          </Button>
        )}
      </View>
    );
  }
  if (status === "missing") {
    return (
      <Text testID="activityDetailMissing" className="text-[13px] text-muted-foreground">
        {missing}
      </Text>
    );
  }
  if (status === "loading") return <ActivityIndicator testID="activityDetailLoading" />;

  return (
    <View testID={`activityDetail-${kind}`}>
      {statement === null ? null : (
        <Text className="font-semibold text-[17px] text-foreground leading-6">{statement}</Text>
      )}
      {facts === undefined ? null : <View className="mt-1 gap-1">{facts}</View>}
      {context === null ? null : (
        <Text className="mt-1 text-[13px] text-muted-foreground leading-5">{context}</Text>
      )}
      {handled === null ? null : (
        <View
          testID="activityDetailHandled"
          accessibilityRole="text"
          className="mt-4 flex-row items-center gap-2"
        >
          <Icon icon={handledTone === "declined" ? X : Check} size={16} tone="secondary" />
          <Text className="min-w-0 flex-1 text-[13px] text-foreground leading-5">{handled}</Text>
        </View>
      )}
      {handled === null || handledLink === null ? null : (
        <Pressable
          testID="activityDetailHandledLink"
          accessibilityRole="link"
          onPress={handledLink.onPress}
          className="-mx-2 min-h-11 justify-center rounded-md px-2 active:bg-muted/50"
        >
          <Text className="font-medium text-[13px] text-foreground underline">
            {handledLink.label}
          </Text>
        </Pressable>
      )}
      {handled !== null || actions === null ? null : (
        <View testID="activityDetailActions" className="mt-4 flex-row flex-wrap gap-2">
          {actions}
        </View>
      )}
      {children}
    </View>
  );
};
