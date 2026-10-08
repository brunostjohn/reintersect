import { m } from "@reintersect/copy/messages";
import { useQuery, useZero } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { mutators, queries } from "@reintersect/zero";
import { useMutation } from "@tanstack/react-query";
import { Effect } from "effect";
import { OrgLogo } from "@/components/OrgLogo";
import { ImageUploadRow } from "@/components/settings/ImageUploadRow";
import { SettingsField } from "@/components/settings/SettingsField";
import { SettingsScaffold } from "@/components/settings/SettingsScaffold";
import { WorkspaceDomain } from "@/components/settings/WorkspaceDomain";
import { useDraftField } from "@/hooks/useDraftField";
import { useMe } from "@/hooks/useMe";
import { entityImageUri, LARGE_AVATAR_RUNG } from "@/lib/apolloCdn";
import { APIClient } from "@/lib/effect/api";
import { eq } from "@/lib/effect/client";
import { createImagePickerUpload } from "@/lib/imagePickerUpload";
import { runMutation } from "@/lib/runMutation";
import { showToast } from "@/lib/toast";

const updateWorkspaceImage = Effect.fnUntraced(function* (payload: FormData) {
  const client = yield* APIClient;
  return yield* client.Workspaces.updateWorkspaceImage({ payload });
});

export default function WorkspaceSettingsScreen() {
  const z = useZero();
  const { me, isAdminOrOwner } = useMe();
  const [org, orgDetails] = useQuery(queries.orgs.current());
  const name = useDraftField(org?.name);

  const saveName = async () => {
    if (!(name.dirty && isAdminOrOwner)) return;
    const submitted = name.value.trim();
    if (submitted.length === 0) {
      name.onChange(org?.name ?? "");
      return;
    }
    try {
      const result = z.mutate(mutators.org.update({ name: submitted }));
      runMutation(result, { silent: true });
      const settled = await result.server;
      if (settled.type === "error") {
        showToast({ kind: "error", title: m.settings_workspace_profile_update_failed() });
        return;
      }
      name.acknowledge(submitted);
    } catch {
      showToast({ kind: "error", title: m.settings_workspace_profile_update_failed() });
    }
  };

  const logoMutation = useMutation(
    eq.mutationOptions({ mutationFn: updateWorkspaceImage, mutationKey: ["updateWorkspaceImage"] }),
  );

  const pickLogo = createImagePickerUpload({
    errorTitle: m.mobile_settings_workspace_couldn_t_update_the_workspace(),
    filename: "logo.jpg",
    upload: logoMutation.mutateAsync,
  });
  const logoEditable = isAdminOrOwner && !logoMutation.isPending;

  return (
    <SettingsScaffold testID="settingsWorkspaceScreen" title={m.common_labels_general()}>
      <ImageUploadRow
        testID="settingsWorkspaceLogoButton"
        accessibilityLabel={m.mobile_settings_workspace_change_workspace_picture()}
        onPress={() => {
          void pickLogo();
        }}
        disabled={!logoEditable}
        pending={logoMutation.isPending}
        showBadge={isAdminOrOwner}
        preview={
          <OrgLogo
            id={org?.id}
            size="lg"
            name={org?.name}
            uri={entityImageUri({
              image: org?.logo,
              imageTransformedAt: org?.imageTransformedAt,
              context: "avatar",
              width: LARGE_AVATAR_RUNG,
            })}
          />
        }
      >
        <Text className="font-medium text-sm">{m.settings_workspace_profile_picture_label()}</Text>
      </ImageUploadRow>

      <SettingsField
        testID="settingsWorkspaceNameInput"
        containerClassName="mt-8"
        label={m.settings_workspace_profile_name_label()}
        description={
          isAdminOrOwner ? undefined : m.mobile_settings_workspace_only_workspace_admins_can_edit()
        }
        value={name.value}
        onChangeText={name.onChange}
        onEndEditing={() => {
          void saveName();
        }}
        placeholder={m.mobile_settings_workspace_workspace_name()}
        autoCapitalize="words"
        returnKeyType="done"
        editable={isAdminOrOwner}
      />

      <WorkspaceDomain
        key={`${org?.id ?? ""}:${org?.emailDomain ?? ""}`}
        orgId={org?.id}
        workspaceName={org?.name ?? m.common_labels_workspace()}
        claimedDomain={org?.emailDomain}
        autoJoinEnabled={org?.letUsersJoinByDomain ?? false}
        role={me?.role}
        ready={orgDetails.type === "complete" && Boolean(me)}
      />
    </SettingsScaffold>
  );
}
