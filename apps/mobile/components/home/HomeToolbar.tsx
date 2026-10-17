import type { NativeDropdownItem } from "@/components/menus/NativeDropdown";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import { useMutation } from "@tanstack/react-query";
import { Stack, useRouter } from "expo-router";
import { ChevronsUpDown } from "lucide-react-native";
import { View } from "react-native";
import { NativeDropdown } from "@/components/menus/NativeDropdown";
import { Icon } from "@/components/native/Icon";
import { OrgLogo } from "@/components/OrgLogo";
import { avatarRung, entityImageUri } from "@/lib/apolloCdn";
import { auth } from "@/lib/auth";
import { NATIVE_ICONS } from "@/lib/nativeIcons.generated";
import { showToast } from "@/lib/toast";

interface Organization {
  id: string;
  name: string;
  slug?: string | null;
  logo?: string | null;
}

const useWorkspaceSwitcher = () => {
  const router = useRouter();
  const { data: activeOrg } = auth.useActiveOrganization();
  const { data: orgs } = auth.useListOrganizations();
  const { refetch: refetchSession } = auth.useSession();
  const { refetch: refetchMember } = auth.useActiveMember();
  const organizations = (orgs ?? []) as Organization[];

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
      if (switchMutation.isPending || org.id === activeOrg?.id) return;
      switchMutation.mutate(org.id);
    },
    icon: org.id === activeOrg?.id ? "check" : undefined,
  }));

  return { activeOrg, items };
};

export const HomeToolbar = () => {
  const router = useRouter();
  const { activeOrg, items } = useWorkspaceSwitcher();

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
                id={activeOrg?.id}
                name={activeOrg?.name ?? undefined}
                uri={entityImageUri({
                  image: activeOrg?.logo,
                  imageTransformedAt: activeOrg?.imageTransformedAt,
                  context: "avatar",
                  width: avatarRung(28),
                })}
              />
              <Text className="shrink font-semibold text-body" numberOfLines={1}>
                {activeOrg?.name}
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
        <Stack.Toolbar.Button
          icon={NATIVE_ICONS["square-pen"]}
          iconRenderingMode="template"
          accessibilityLabel={m.common_labels_new_conversation()}
          onPress={() => router.push("/composer")}
        />
      </Stack.Toolbar>
    </>
  );
};
