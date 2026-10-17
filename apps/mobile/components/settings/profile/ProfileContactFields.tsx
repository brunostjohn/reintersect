import type { ContactChange, ProfileCardField } from "./types";
import { m } from "@reintersect/copy/messages";
import { isLikelyEmail, isLikelyPhone } from "@reintersect/effect/schema";
import { Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { GroupedSwitchRow } from "@/components/settings/GroupedRows";
import { AutosaveField } from "./AutosaveField";

const validatePhone = (value: string) =>
  value.length === 0 || isLikelyPhone(value) ? undefined : m.member_profile_phone_invalid();

const validateEmail = (value: string) =>
  isLikelyEmail(value) ? undefined : m.member_profile_email_invalid();

export interface ProfileContactFieldsProps {
  phone: string | null;
  email: string | null;
  shareEmail: boolean;
  signInEmail: string;
  failure: (field: ProfileCardField) => string | undefined;
  onSave: (change: ContactChange) => void;
}

export const ProfileContactFields = ({
  phone,
  email,
  shareEmail,
  signInEmail,
  failure,
  onSave,
}: ProfileContactFieldsProps) => (
  <>
    <View className="px-4 pt-4 pb-2">
      <AutosaveField
        testID="profilePhoneField"
        label={m.member_profile_phone_label()}
        value={phone ?? ""}
        hint={m.member_profile_phone_hint()}
        placeholder={m.member_profile_phone_placeholder()}
        autoComplete="tel"
        textContentType="telephoneNumber"
        keyboardType="phone-pad"
        failure={failure("phone")}
        validate={validatePhone}
        onSave={(next) => onSave({ phone: next.length === 0 ? null : next })}
      />
    </View>
    <View className="border-border border-t">
      <GroupedSwitchRow
        testID="profileShareEmailSwitch"
        label={m.member_profile_share_email_label()}
        subtitle={m.member_profile_share_email_hint()}
        value={shareEmail}
        onValueChange={(next) => onSave({ shareEmail: next })}
      />
      {failure("shareEmail") ? (
        <Text
          accessibilityLiveRegion="polite"
          className="-mt-2 px-4 pb-3 text-[13px] text-destructive leading-[18px]"
        >
          {failure("shareEmail")}
        </Text>
      ) : null}
      {shareEmail ? (
        <View className="-mt-1 px-4 pb-2">
          <AutosaveField
            testID="profileEmailField"
            label={m.member_profile_email_label()}
            value={email ?? signInEmail}
            hint={m.member_profile_email_hint()}
            autoComplete="email"
            textContentType="emailAddress"
            keyboardType="email-address"
            autoCapitalize="none"
            failure={failure("email")}
            validate={validateEmail}
            onSave={(next) => onSave({ email: next })}
          />
        </View>
      ) : null}
    </View>
  </>
);
