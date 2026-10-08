import type { ReactNode } from "react";
import type { TextInput } from "react-native";
import type { OnboardingFlow, OnboardingStepSlug } from "@/components/onboarding/steps";
import { m } from "@reintersect/copy/messages";
import { captureException } from "@sentry/react-native";
import { useMutation } from "@tanstack/react-query";
import { Effect } from "effect";
import { useRef, useState } from "react";
import { OnboardingField } from "@/components/onboarding/OnboardingField";
import { OnboardingStepLayout } from "@/components/onboarding/OnboardingStepLayout";
import { captureOnboardingStep } from "@/components/onboarding/onboardingAnalytics";
import { auth } from "@/lib/auth";
import { APIClient } from "@/lib/effect/api";
import { eq } from "@/lib/effect/client";
import { haptics } from "@/lib/haptics";

export interface YouStepProps {
  steps: readonly OnboardingStepSlug[];
  flow: OnboardingFlow;
  footer?: ReactNode;
}

interface ProfileNames {
  firstName: string;
  lastName: string;
}

const saveProfile = Effect.fnUntraced(function* ({ firstName, lastName }: ProfileNames) {
  const client = yield* APIClient;
  const payload = new FormData();
  payload.append("firstName", firstName);
  payload.append("lastName", lastName);
  return yield* client.Onboarding.onboardingYou({ payload });
});

export const YouStep = ({ steps, flow, footer }: YouStepProps) => {
  const { refetch: refetchSession } = auth.useSession();
  const lastNameRef = useRef<TextInput>(null);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const names = { firstName: firstName.trim(), lastName: lastName.trim() };
  const complete = names.firstName.length > 0 && names.lastName.length > 0;

  const profileMutation = useMutation(
    eq.mutationOptions({
      mutationKey: ["onboarding", "profile"],
      mutationFn: saveProfile,
      onSuccess: async () => {
        haptics.success();
        captureOnboardingStep({ flow, event: "onboarding_step_completed", step: "you", steps });
        await refetchSession();
      },
      onError: (cause) => captureException(cause),
    }),
  );

  const save = () => {
    if (!complete || profileMutation.isPending) return;
    profileMutation.mutate(names);
  };

  return (
    <OnboardingStepLayout
      testID="onboardingScreen"
      steps={steps}
      current="you"
      title={m.onboarding_you_title()}
      description={m.onboarding_you_description()}
      notice={profileMutation.isError ? m.mobile_onboarding_profile_failed() : null}
      primary={{
        disabled: !complete,
        label: m.common_actions_continue(),
        loading: profileMutation.isPending,
        onPress: save,
        testID: "onboardingSaveProfile",
      }}
      footer={footer}
    >
      <OnboardingField
        testID="onboardingFirstName"
        autoFocus
        value={firstName}
        onChangeText={setFirstName}
        editable={!profileMutation.isPending}
        label={m.onboarding_you_first_name_label()}
        autoCapitalize="words"
        autoComplete="given-name"
        textContentType="givenName"
        returnKeyType="next"
        submitBehavior="submit"
        onSubmitEditing={() => lastNameRef.current?.focus()}
      />
      <OnboardingField
        ref={lastNameRef}
        testID="onboardingLastName"
        value={lastName}
        onChangeText={setLastName}
        editable={!profileMutation.isPending}
        label={m.onboarding_you_last_name_label()}
        autoCapitalize="words"
        autoComplete="family-name"
        textContentType="familyName"
        returnKeyType="done"
        onSubmitEditing={save}
      />
    </OnboardingStepLayout>
  );
};
