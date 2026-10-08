import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import { useMutation } from "@tanstack/react-query";
import { Redirect, useLocalSearchParams, useRouter } from "expo-router";
import { ArrowLeft } from "lucide-react-native";
import { useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { AuthScaffold } from "@/components/auth/AuthScaffold";
import { AuthTextAction } from "@/components/auth/AuthTextAction";
import { OTP_LENGTH, OtpCodeField } from "@/components/auth/OtpCodeField";
import { useResendCode } from "@/components/auth/useResendCode";
import { useTheme } from "@/hooks/useTheme";
import { auth } from "@/lib/auth";
import { haptics } from "@/lib/haptics";

const resolveOrgDestination = (
  orgs: readonly unknown[] | null | undefined,
  activeOrganizationId: string | null | undefined,
): "/" | "/onboarding" | "/pick-org" => {
  if (orgs?.length === 0) return "/onboarding";
  if (orgs?.length && !activeOrganizationId) return "/pick-org";
  return "/";
};

export default function OTP() {
  const { email = "" } = useLocalSearchParams<{ email: string }>();
  const router = useRouter();
  const theme = useTheme();
  const [code, setCode] = useState("");
  const [invalidCode, setInvalidCode] = useState(false);
  const resend = useResendCode(email, () => {
    setInvalidCode(false);
    setCode("");
  });

  const otpMutation = useMutation({
    mutationKey: ["otp"],
    mutationFn: async (otp: string) => {
      setInvalidCode(false);

      const { error } = await auth.signIn.emailOtp({ email, otp });

      if (error && "code" in error && error.code === "INVALID_OTP") {
        haptics.error();
        setCode("");
        setInvalidCode(true);
        return;
      }

      if (error) throw error;

      const { data: sessionData, error: sessionError } = await auth.getSession();
      if (sessionError) throw sessionError;

      if (!(sessionData?.user.firstName && sessionData?.user.lastName)) {
        router.push("/onboarding");
        return;
      }

      const { data: orgs, error: orgsError } = await auth.organization.list();
      if (orgsError) throw orgsError;

      router.push(resolveOrgDestination(orgs, sessionData?.session?.activeOrganizationId));
    },
    onError: (cause) => captureException(cause),
  });

  const verify = (otp: string) => {
    if (otp.length !== OTP_LENGTH || otpMutation.isPending) return;
    otpMutation.mutate(otp);
  };

  const changeCode = (next: string) => {
    if (otpMutation.isPending) return;
    setCode(next);
    if (invalidCode) setInvalidCode(false);
    if (next.length === OTP_LENGTH && next !== code) verify(next);
  };

  if (!email) return <Redirect href="/login" />;

  return (
    <AuthScaffold subtitle={m.auth_otp_description({ email })}>
      <View className="gap-3">
        <OtpCodeField
          testID="otpInput"
          value={code}
          onChangeText={changeCode}
          invalid={invalidCode}
        />
        {invalidCode ? (
          <Text accessibilityLiveRegion="polite" className="text-center text-destructive text-sm">
            {m.mobile_app_otp_invalid()}
          </Text>
        ) : null}
        {otpMutation.isError ? (
          <Text className="text-center text-destructive text-sm">
            {m.mobile_app_otp_failed_to_sign_in_please()}
          </Text>
        ) : null}
      </View>
      <View className="gap-3">
        <Button
          testID="otpContinueButton"
          variant="brand"
          disabled={code.length !== OTP_LENGTH || otpMutation.isPending}
          onPress={() => verify(code)}
        >
          {otpMutation.isPending ? <ActivityIndicator color={theme.brandForeground} /> : null}
          <Text>{m.common_actions_sign_in()}</Text>
        </Button>
        <View>
          <AuthTextAction
            testID="otpResendButton"
            label={resend.label}
            accessibilityLabel={m.mobile_app_otp_resend_code()}
            disabled={resend.disabled}
            onPress={resend.resend}
          />
          {resend.failed ? (
            <Text className="text-center text-destructive text-sm">
              {m.auth_otp_resend_failed()}
            </Text>
          ) : null}
          <AuthTextAction
            icon={ArrowLeft}
            label={m.common_actions_go_back()}
            onPress={() => router.back()}
          />
        </View>
      </View>
    </AuthScaffold>
  );
}
