import { effectTsResolver } from "@hookform/resolvers/effect-ts";
import { Button, Input, Label, Text } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import { useMutation } from "@tanstack/react-query";
import { Schema } from "effect";
import { useRouter } from "expo-router";
import { Controller, useForm } from "react-hook-form";
import { View } from "react-native";
import { Logo } from "@/components/icons";
import { auth } from "@/lib";

export default function Login() {
  const router = useRouter();

  const {
    control,
    handleSubmit,
    formState: { errors },
  } = useForm({
    defaultValues: {
      email: "",
    },
    resolver: effectTsResolver(
      Schema.Struct({
        email: Schema.String.pipe(
          Schema.minLength(1, { message: () => "Email must be at least 1 characters long." }),
          Schema.maxLength(254, { message: () => "Email must be at most 254 characters long." }),
          Schema.nonEmptyString({ message: () => "Email is required" }),
        ),
      }),
    ),
  });

  const signInMutation = useMutation({
    mutationKey: ["signIn"],
    mutationFn: async (email: string) => {
      const { error: waitlistError, data: waitlistData } = await auth.waitlist.add({
        email,
      });

      if (waitlistError) {
        throw waitlistError;
      }

      if (!(waitlistData.allowedAccess || waitlistData.invitationExists)) {
        router.push({
          pathname: "/waitlist",
          params: { alreadyOnWaitlist: waitlistData.alreadyOnWaitlist.toString() },
        });
        return;
      }

      await auth.emailOtp.sendVerificationOtp({
        email: email as string,
        type: "sign-in",
        fetchOptions: {
          throw: true,
        },
      });

      router.push({ pathname: "/otp", params: { email } });
    },
    onError: (e) => {
      captureException(e);
      console.error(e);
    },
  });

  const onSubmit = ({ email }: { email: string }) => {
    signInMutation.mutate(email);
  };

  return (
    <View className="flex-1 items-center justify-center gap-6 p-8">
      <View className="flex flex-col items-center justify-center gap-2">
        <Logo height={50} width={50} />
        <View className="flex flex-col items-center justify-center gap-0">
          <Text variant="h3" className="font-sans text-center">
            Reintersect
          </Text>
          <Text variant="muted" className="text-center">
            It's good to see you.
          </Text>
        </View>
      </View>
      <View className="flex flex-col items-start justify-center gap-2 w-full">
        <Label>Email</Label>
        <Controller
          name="email"
          control={control}
          render={({ field: { onChange, onBlur, value } }) => (
            <Input
              keyboardType="email-address"
              textContentType="emailAddress"
              autoCapitalize="none"
              autoComplete="email"
              placeholder="you@company.com"
              onChangeText={onChange}
              onBlur={onBlur}
              value={value}
              editable={!signInMutation.isPending}
            />
          )}
        />
        {errors.email && (
          <Text variant="muted" className="text-destructive">
            {errors.email?.message}
          </Text>
        )}
      </View>
      <Button
        className="w-full bg-brand-700 active:bg-brand-800"
        onPress={handleSubmit(onSubmit)}
        disabled={signInMutation.isPending}
      >
        <Text className="text-white">Continue</Text>
      </Button>
    </View>
  );
}
