import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import type { ChatRowFlash } from "./types";
import { Text } from "@reintersect/ui-react-native";
import { Phone } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { ChatRowSurface } from "./ChatRowSurface";
import { ChatTime } from "./ChatTime";

const FRAME_ICON_SIZE = 16;

export interface ChatCallFrameProps {
  testID: string;
  author: string;
  at: number;
  title: string;
  flash: ChatRowFlash | null;
  live?: boolean;
  headline?: string | null;
  icon?: LucideIcon;
  status?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}

export const ChatCallFrame = ({
  testID,
  author,
  at,
  title,
  flash,
  live = false,
  headline = null,
  icon = Phone,
  status,
  action,
  children,
}: ChatCallFrameProps) => (
  <ChatRowSurface flash={flash} className="px-4 pt-3 pb-0.5" testID={testID}>
    <View className="flex-row gap-3">
      <View className="w-8 shrink-0 items-center">
        <View className="size-8 items-center justify-center rounded-full bg-muted">
          <Icon icon={icon} size={FRAME_ICON_SIZE} tone="secondary" />
        </View>
      </View>
      <View className="min-w-0 flex-1">
        <View className="min-h-5 min-w-0 flex-row items-center gap-2">
          <Text numberOfLines={1} className="min-w-0 shrink font-semibold text-sm leading-5">
            {author}
          </Text>
          <ChatTime at={at} />
        </View>
        <View className="mt-1 max-w-xl items-start gap-2.5 rounded-xl border border-border/70 px-3 py-2.5">
          <View className="w-full min-w-0 gap-0.5">
            <Text numberOfLines={2} className="font-medium font-sans text-sm leading-5">
              {title}
            </Text>
            {status ? (
              <View className="min-w-0 flex-row flex-wrap items-center gap-x-1.5">
                {live ? (
                  <View
                    className="size-1.5 shrink-0 rounded-full bg-brand-600 dark:bg-brand-300"
                    testID="chatCallLiveDot"
                  />
                ) : null}
                {status}
              </View>
            ) : null}
            {headline ? (
              <Text
                numberOfLines={2}
                className="font-sans text-[13px] text-foreground/80 leading-5"
              >
                {headline}
              </Text>
            ) : null}
            {children ? <View className="mt-1.5 min-w-0">{children}</View> : null}
          </View>
          {action}
        </View>
      </View>
    </View>
  </ChatRowSurface>
);

export interface ChatCallStatusTextProps {
  children: ReactNode;
}

export const ChatCallStatusText = ({ children }: ChatCallStatusTextProps) => (
  <Text className="font-sans text-muted-foreground text-xs tabular-nums leading-4">{children}</Text>
);
