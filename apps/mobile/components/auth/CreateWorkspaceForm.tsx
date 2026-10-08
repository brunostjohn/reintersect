import type { useCreateWorkspace } from "@/components/onboarding/useCreateWorkspace";
import { m } from "@reintersect/copy/messages";
import { ScrollView } from "react-native";
import { FormField } from "@/components/native/FormField";
import { TextField } from "@/components/native/TextField";

export interface CreateWorkspaceFormProps {
  workspace: ReturnType<typeof useCreateWorkspace>;
  name: string;
  onNameChange: (name: string) => void;
  onSubmit: () => void;
}

export const CreateWorkspaceForm = ({
  workspace,
  name,
  onNameChange,
  onSubmit,
}: CreateWorkspaceFormProps) => (
  <ScrollView
    className="flex-1 bg-background"
    contentInsetAdjustmentBehavior="automatic"
    keyboardShouldPersistTaps="handled"
  >
    <FormField
      label={m.onboarding_workspace_name_label()}
      helper={workspace.failed ? undefined : m.onboarding_workspace_description()}
      error={workspace.failed ? m.onboarding_workspace_create_failed() : undefined}
    >
      <TextField
        testID="pickOrgWorkspaceName"
        autoFocus
        value={name}
        onChangeText={onNameChange}
        editable={!workspace.isPending}
        accessibilityLabel={m.onboarding_workspace_name_label()}
        autoCapitalize="words"
        autoComplete="organization"
        textContentType="organizationName"
        returnKeyType="done"
        onSubmitEditing={onSubmit}
        invalid={workspace.failed}
      />
    </FormField>
    {workspace.inviteCode.visible ? (
      <FormField
        label={m.onboarding_workspace_invite_code_label()}
        helper={m.onboarding_workspace_invite_code_description()}
        error={workspace.inviteCode.error}
      >
        <TextField
          testID="pickOrgInviteCode"
          value={workspace.inviteCode.value}
          onChangeText={workspace.inviteCode.onChange}
          editable={!workspace.isPending}
          accessibilityLabel={m.onboarding_workspace_invite_code_label()}
          autoCapitalize="characters"
          autoComplete="off"
          autoCorrect={false}
          spellCheck={false}
          className="font-[Menlo]"
          returnKeyType="done"
          onSubmitEditing={onSubmit}
          invalid={workspace.inviteCode.error !== undefined}
        />
      </FormField>
    ) : null}
  </ScrollView>
);
