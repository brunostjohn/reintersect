import { effectTsResolver } from "@hookform/resolvers/effect-ts";
import { Button, Input, Label, Text } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import { useMutation } from "@tanstack/react-query";
import { Schema } from "effect";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { View } from "react-native";
import { Logo } from "@/components/icons";
import { auth } from "@/lib";

export default function OTP() {
  const { email } = useLocalSearchParams<{ email: string }>();
  const router = useRouter();
  const [invalidOTP, setInvalidOTP] = useState(false);

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm({
    defaultValues: {
      otp: "",
    },
    resolver: effectTsResolver(
      Schema.Struct({
        otp: Schema.String.pipe(
          Schema.minLength(1, { message: () => "OTP must be at least 1 characters long." }),
          Schema.maxLength(6, { message: () => "OTP must be at most 6 characters long." }),
          Schema.nonEmptyString({ message: () => "OTP is required" }),
          Schema.filter((s) => /^\d+$/.test(s), { message: () => "OTP must be a number" }),
        ),
      }),
    ),
  });

  const otpMutation = useMutation({
    mutationKey: ["otp"],
    mutationFn: async (otp: string) => {
      setInvalidOTP(false);

      const { error } = await auth.signIn.emailOtp({
        email,
        otp,
      });

      if (error && "code" in error && error.code === "INVALID_OTP") {
        setInvalidOTP(true);
        return;
      }

      if (error) {
        throw error;
      }

      const { data: sessionData, error: sessionError } = await auth.getSession();
      if (sessionError) {
        throw sessionError;
      }

      // @ts-expect-error - this exists
      if (!(sessionData.user.firstName && sessionData.user.lastName)) {
        router.push("/onboarding");
        return;
      }

      const { data: orgs, error: orgsError } = await auth.organization.list();

      if (orgsError) {
        throw orgsError;
      }

      // @ts-expect-error - this exists
      if (orgs?.length === 0 && !(sessionData.user.firstName && sessionData.user.lastName)) {
        router.push("/onboarding");
      }

      // @ts-expect-error - this exists
      if (orgs?.length === 0 && sessionData.user.firstName && sessionData.user.lastName) {
        router.push("/onboarding");
        return;
      }

      // @ts-expect-error - this exists
      if (orgs?.length && !sessionData?.session?.activeOrganizationId) {
        router.push("/pick-org");
        return;
      }

      router.push("/");
    },
    onError: (e) => {
      captureException(e);
      console.error(e);
    },
  });

  const onSubmit = ({ otp }: { otp: string }) => {
    otpMutation.mutate(otp);
  };

  if (!email) {
    router.push("/login");
    return;
  }

  return (
    <View className="flex-1 items-center justify-center gap-6 p-8">
      <View className="flex flex-col items-center justify-center gap-2">
        <Logo height={50} width={50} />
        <View className="flex flex-col items-center justify-center gap-0">
          <Text variant="h3" className="font-sans text-center">
            Reintersect
          </Text>
          <Text variant="muted" className="text-center">
            Enter the One Time Passcode sent to {email}.
          </Text>
        </View>
      </View>
      <View className="flex flex-col items-start justify-center gap-2 w-full">
        <Label>One Time Passcode</Label>
        <Controller
          name="otp"
          control={control}
          render={({ field: { onChange, onBlur, value } }) => (
            <Input
              textContentType="oneTimeCode"
              autoComplete="one-time-code"
              keyboardType="numeric"
              placeholder="000000"
              onChangeText={onChange}
              onBlur={onBlur}
              value={value}
              editable={!otpMutation.isPending}
            />
          )}
        />
        {errors.otp && (
          <Text variant="muted" className="text-destructive">
            {errors.otp?.message}
          </Text>
        )}
        {invalidOTP && (
          <Text variant="muted" className="text-destructive">
            Invalid OTP. Please try again.
          </Text>
        )}
        {otpMutation.isError && (
          <Text variant="muted" className="text-destructive">
            Failed to sign in. Please try again.
          </Text>
        )}
      </View>
      <Button
        className="w-full bg-brand-700 active:bg-brand-800"
        onPress={handleSubmit(onSubmit)}
        disabled={otpMutation.isPending}
      >
        <Text className="text-white">Continue</Text>
      </Button>
    </View>
  );
}
