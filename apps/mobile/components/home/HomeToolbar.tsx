import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import { useMutation } from "@tanstack/react-query";
import { Schema } from "effect";
import { Stack, useRouter } from "expo-router";
import { ChevronsUpDown } from "lucide-react-native";
import { useEffect } from "react";
import { View } from "react-native";
import { UserAvatar } from "@/components/AvatarWrapper";
import { AccountStatusSheets } from "@/components/memberStatus/AccountStatusSheets";
import { useAccountStatusMenu } from "@/components/memberStatus/useAccountStatusMenu";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { OrgLogo } from "@/components/OrgLogo";
import { avatarRung, entityImageUri } from "@/lib/apolloCdn";
import { auth } from "@/lib/auth";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";
import { createPreferenceStore, usePreference } from "@/lib/preferenceStore";
import { showToast } from "@/lib/toast";

const ACCOUNT_AVATAR_SIZE = 32;
const LOGO_SIZE = 28;

interface Organization {
  id: string;
  name: string;
  slug?: string | null;
  logo?: string | null;
  imageTransformedAt?: Date | number | null;
}

const WorkspaceSnapshot = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  logoUri: Schema.NullOr(Schema.String),
});

const workspaceSnapshots = createPreferenceStore({
  schema: Schema.parseJson(Schema.NullOr(WorkspaceSnapshot)),
  fallback: null,
});

const snapshotKey = (organizationId: string) =>
  `reintersect::preferences::workspace-switcher::${organizationId}`;

const logoUriOf = (org: Organization) =>
  entityImageUri({
    image: org.logo,
    imageTransformedAt: org.imageTransformedAt,
    context: "avatar",
    width: avatarRung(LOGO_SIZE),
  }) ?? null;

const useWorkspaceSnapshot = (activeId: string, live: Organization | undefined) => {
  const stored = usePreference(workspaceSnapshots, snapshotKey(activeId));
  const liveId = live?.id;
  const liveName = live?.name;
  const liveLogoUri = live === undefined ? null : logoUriOf(live);
  const unchanged =
    stored?.id === liveId && stored?.name === liveName && stored?.logoUri === liveLogoUri;

  useEffect(() => {
    if (liveId === undefined || liveName === undefined || unchanged) return;
    workspaceSnapshots.write(snapshotKey(liveId), {
      id: liveId,
      name: liveName,
      logoUri: liveLogoUri,
    });
  }, [liveId, liveName, liveLogoUri, unchanged]);

  if (liveId === undefined || liveName === undefined) return stored;

  return { id: liveId, name: liveName, logoUri: liveLogoUri };
};

const useWorkspaceSwitcher = () => {
  const router = useRouter();
  const { data: activeOrg } = auth.useActiveOrganization();
  const { data: orgs } = auth.useListOrganizations();
  const { data: session, refetch: refetchSession } = auth.useSession();
  const { refetch: refetchMember } = auth.useActiveMember();
  const organizations = (orgs ?? []) as Organization[];
  const activeId = session?.session?.activeOrganizationId ?? activeOrg?.id ?? "";
  const live =
    activeOrg?.id === activeId ? activeOrg : organizations.find((org) => org.id === activeId);
  const workspace = useWorkspaceSnapshot(activeId, live);

  const switchMutation = useMutation({
    mutationKey: ["switchOrganization"],
    mutationFn: async (organizationId: string) => {
      const { error } = await auth.organization.setActive({ organizationId });
      if (error) throw error;
      await Promise.all([refetchSession(), refetchMember()]);
    },
    onSuccess: () => {
      router.replace("/");
    },
    onError: (error) => {
      captureException(error);
      showToast({
        detail: m.common_feedback_please_try_again(),
        kind: "error",
        title: m.sidebar_org_switch_failed(),
      });
    },
  });

  const items: NativeDropdownItem[] = organizations.map((org) => ({
    label: org.name,
    onPress: () => {
      if (switchMutation.isPending || org.id === activeId) return;
      switchMutation.mutate(org.id);
    },
    icon: org.id === activeId ? "check" : undefined,
  }));

  return { workspace, items };
};

export const HomeToolbar = () => {
  const router = useRouter();
  const { workspace, items } = useWorkspaceSwitcher();
  const account = useAccountStatusMenu();

  return (
    <>
      <Stack.Toolbar placement="left">
        <Stack.Toolbar.View>
          <NativeDropdown items={items} label={m.common_labels_workspace()}>
            <View
              testID="workspaceSwitcherButton"
              accessibilityLabel={m.sidebar_org_switch_workspace()}
              accessibilityRole="button"
              className="h-9 max-w-56 flex-row items-center gap-2 pr-2 pl-1"
            >
              <OrgLogo
                id={workspace?.id}
                name={workspace?.name}
                uri={workspace?.logoUri ?? undefined}
              />
              <Text className="shrink font-semibold text-body" numberOfLines={1}>
                {workspace?.name}
              </Text>
              <Icon icon={ChevronsUpDown} size={14} tone="secondary" />
            </View>
          </NativeDropdown>
        </Stack.Toolbar.View>
      </Stack.Toolbar>
      <Stack.Toolbar placement="right">
        <Stack.Toolbar.Button
          icon={NATIVE_ICONS.settings}
          iconRenderingMode="template"
          accessibilityLabel={m.common_labels_workspace_settings()}
          onPress={() => router.push("/settings")}
        />
        <Stack.Toolbar.View>
          <NativeDropdown items={account.items} label={account.label}>
            <View
              testID="accountMenuButton"
              accessibilityLabel={m.mobile_status_account_menu()}
              accessibilityRole="button"
              className="size-9 items-center justify-center"
            >
              <UserAvatar presence size={ACCOUNT_AVATAR_SIZE} />
            </View>
          </NativeDropdown>
        </Stack.Toolbar.View>
      </Stack.Toolbar>
      <AccountStatusSheets state={account.sheets} />
    </>
  );
};
