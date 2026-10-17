import type { ProfileContactRow } from "./types";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import * as Clipboard from "expo-clipboard";
import { Mail, Phone } from "lucide-react-native";
import { Linking, Pressable, View } from "react-native";
import { Icon } from "@/components/native/Icon";
import { CopyFeedbackIcon } from "@/components/publicLinks/CopyFeedbackIcon";
import { useCopyFeedback } from "@/components/publicLinks/useCopyFeedback";
import { showToast } from "@/lib/toast";
import { profileContactRows } from "./memberProfile";

const writeClipboard = (value: string) =>
  Clipboard.setStringAsync(value).then(
    () => true,
    (error: unknown) => {
      captureException(error);
      showToast({ kind: "error", title: m.common_feedback_copy_failed_try_again() });

      return false;
    },
  );

const openHref = (href: string) => {
  Linking.openURL(href).catch((error: unknown) => {
    captureException(error);
    showToast({ kind: "error", title: m.mobile_rich_link_open_failed() });
  });
};

interface ContactRowItemProps {
  row: ProfileContactRow;
}

const ContactRowItem = ({ row }: ContactRowItemProps) => {
  const { copied, copy } = useCopyFeedback(row.value);
  const email = row.kind === "email";
  const copyValue = () => copy(() => writeClipboard(row.value));

  return (
    <View className="h-7 min-w-0 flex-row items-center gap-1">
      <Pressable
        onPress={() => openHref(row.href)}
        onLongPress={copyValue}
        accessibilityRole="link"
        accessibilityLabel={row.value}
        accessibilityHint={email ? m.member_profile_send_email() : m.member_profile_call_phone()}
        className="-ml-1 h-7 min-w-0 flex-1 flex-row items-center gap-2 rounded-md px-1 active:bg-foreground/[0.06]"
      >
        <View className="size-4 shrink-0 items-center justify-center">
          <Icon icon={email ? Mail : Phone} size={14} tone="secondary" />
        </View>
        <Text className="min-w-0 shrink text-[13px] text-foreground/85" numberOfLines={1}>
          {row.value}
        </Text>
      </Pressable>
      <Pressable
        onPress={copyValue}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={
          email
            ? m.member_profile_copy_email_value({ email: row.value })
            : m.member_profile_copy_phone_value({ phone: row.value })
        }
        className="size-7 shrink-0 items-center justify-center rounded-full active:bg-foreground/[0.08]"
      >
        <CopyFeedbackIcon copied={copied} size={14} tone="secondary" />
      </Pressable>
    </View>
  );
};

export interface ProfileContactRowsProps {
  email: string | null;
  phone: string | null;
}

export const ProfileContactRows = ({ email, phone }: ProfileContactRowsProps) => {
  const rows = profileContactRows({ email, phone });

  if (rows.length === 0) return null;

  return (
    <View className="min-w-0">
      {rows.map((row) => (
        <ContactRowItem key={row.kind} row={row} />
      ))}
    </View>
  );
};
