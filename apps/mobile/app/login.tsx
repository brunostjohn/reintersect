import { effectTsResolver } from "@hookform/resolvers/effect-ts";
import { m } from "@reintersect/copy/messages";
import { Button, Text } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import { useMutation } from "@tanstack/react-query";
import { Schema } from "effect";
import { useRouter } from "expo-router";
import { Controller, useForm } from "react-hook-form";
import { ActivityIndicator, Alert } from "react-native";
import { AuthScaffold } from "@/components/auth/AuthScaffold";
import { OrDivider } from "@/components/auth/OrDivider";
import { usePendingInviteInfo } from "@/components/auth/usePendingInviteInfo";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { FormField } from "@/components/native/FormField";
import { TextField } from "@/components/native/TextField";
import { useTheme } from "@/hooks/useTheme";
import { auth } from "@/lib/auth";

const LoginSchema = Schema.Struct({
  email: Schema.String.pipe(
    Schema.minLength(1, { message: () => m.mobile_login_email_required() }),
    Schema.maxLength(254, { message: () => m.mobile_login_email_too_long() }),
    Schema.nonEmptyString({ message: () => m.mobile_login_email_required() }),
  ),
});

export default function Login() {
  const router = useRouter();
  const theme = useTheme();

  const {
    control,
    handleSubmit,
    watch,
    formState: { errors },
  } = useForm({
    defaultValues: { email: "" },
    resolver: effectTsResolver(LoginSchema),
  });

  const signInMutation = useMutation({
    mutationKey: ["signIn"],
    mutationFn: async (email: string) => {
      await auth.emailOtp.sendVerificationOtp({
        email,
        type: "sign-in",
        fetchOptions: { throw: true },
      });

      router.push({ pathname: "/otp", params: { email } });
    },
    onError: (cause) => captureException(cause),
  });

  const googleMutation = useMutation({
    mutationFn: async () => {
      const { error } = await auth.signIn.social({ provider: "google", callbackURL: "/" });
      if (error) throw error;
    },
    onError: (cause) => {
      captureException(cause);
      Alert.alert(m.auth_login_google_start_failed());
    },
  });

  const { data: invite } = usePendingInviteInfo();

  const inviteLine = () => {
    if (!invite) return undefined;
    if (invite.expiresAt < Date.now()) return m.auth_invite_expired();
    return m.auth_login_invited_description({
      inviterName: invite.inviterName,
      workspaceName: invite.orgName,
    });
  };

  const submit = handleSubmit(({ email }) => signInMutation.mutate(email.trim()));
  const busy = signInMutation.isPending || googleMutation.isPending;
  const emailError =
    errors.email?.message ?? (signInMutation.isError ? m.auth_login_request_failed() : undefined);

  return (
    <AuthScaffold subtitle={inviteLine()}>
      <FormField label={m.common_forms_email()} className="mx-0 mt-0" error={emailError}>
        <Controller
          name="email"
          control={control}
          render={({ field: { onChange, onBlur, value } }) => (
            <TextField
              testID="loginEmailInput"
              autoFocus
              accessibilityLabel={m.common_forms_email()}
              placeholder={m.mobile_login_email_placeholder()}
              keyboardType="email-address"
              textContentType="emailAddress"
              autoComplete="email"
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="go"
              onSubmitEditing={() => void submit()}
              onChangeText={onChange}
              onBlur={onBlur}
              value={value}
              editable={!busy}
              invalid={emailError !== undefined}
            />
          )}
        />
      </FormField>
      <Button
        testID="loginContinueButton"
        variant="brand"
        disabled={busy || watch("email").trim() === ""}
        onPress={() => void submit()}
      >
        {signInMutation.isPending ? <ActivityIndicator color={theme.brandForeground} /> : null}
        <Text>{m.common_actions_continue()}</Text>
      </Button>
      <OrDivider />
      <Button variant="outline" disabled={busy} onPress={() => googleMutation.mutate()}>
        {googleMutation.isPending ? <ActivityIndicator /> : <BrandLogo name="google" size={16} />}
        <Text>{m.auth_login_continue_with_google()}</Text>
      </Button>
    </AuthScaffold>
  );
}
