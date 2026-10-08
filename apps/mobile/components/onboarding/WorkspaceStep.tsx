import type { ReactNode } from "react";
import type { OnboardingStepSlug } from "@/components/onboarding/steps";
import { m } from "@reintersect/copy/messages";
import { useState } from "react";
import { OnboardingField } from "@/components/onboarding/OnboardingField";
import { OnboardingStepLayout } from "@/components/onboarding/OnboardingStepLayout";
import { captureOnboardingStep } from "@/components/onboarding/onboardingAnalytics";
import { useCreateWorkspace } from "@/components/onboarding/useCreateWorkspace";

export interface WorkspaceStepProps {
  steps: readonly OnboardingStepSlug[];
  footer?: ReactNode;
}

export const WorkspaceStep = ({ steps, footer }: WorkspaceStepProps) => {
  const [name, setName] = useState("");
  const workspace = useCreateWorkspace(() =>
    captureOnboardingStep({
      flow: "owner",
      event: "onboarding_step_completed",
      step: "workspace",
      steps,
    }),
  );
  const ready = name.trim().length > 0 && !workspace.missingInviteCode;
  const create = () => workspace.create(name);

  return (
    <OnboardingStepLayout
      testID="onboardingScreen"
      steps={steps}
      current="workspace"
      title={m.onboarding_workspace_title()}
      description={m.onboarding_workspace_description()}
      notice={workspace.failed ? m.onboarding_workspace_create_failed() : null}
      primary={{
        disabled: !ready,
        label: m.common_actions_continue(),
        loading: workspace.isPending,
        onPress: create,
        testID: "onboardingCreateWorkspace",
      }}
      footer={footer}
    >
      <OnboardingField
        testID="onboardingWorkspaceName"
        autoFocus
        value={name}
        onChangeText={setName}
        editable={!workspace.isPending}
        label={m.onboarding_workspace_name_label()}
        autoCapitalize="words"
        autoComplete="organization"
        textContentType="organizationName"
        returnKeyType="done"
        onSubmitEditing={create}
      />
      {workspace.inviteCode.visible ? (
        <OnboardingField
          testID="onboardingInviteCode"
          value={workspace.inviteCode.value}
          onChangeText={workspace.inviteCode.onChange}
          editable={!workspace.isPending}
          label={m.onboarding_workspace_invite_code_label()}
          helper={m.onboarding_workspace_invite_code_description()}
          error={workspace.inviteCode.error}
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect={false}
          spellCheck={false}
          className="font-[Menlo]"
          returnKeyType="done"
          onSubmitEditing={create}
        />
      ) : null}
    </OnboardingStepLayout>
  );
};
