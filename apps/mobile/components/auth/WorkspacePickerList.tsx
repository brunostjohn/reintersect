import { LegendList } from "@legendapp/list/react-native";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { CirclePlus } from "lucide-react-native";
import { useMemo } from "react";
import { ActivityIndicator, View } from "react-native";
import { useOrgMemberCounts } from "@/components/auth/useOrgMemberCounts";
import { Icon } from "@/components/native/Icon";
import { ListRow } from "@/components/native/ListRow";
import { OrgLogo } from "@/components/OrgLogo";
import { avatarRung, entityImageUri } from "@/lib/apolloCdn";

export interface PickableWorkspace {
  id: string;
  name: string;
  logo?: string | null;
  imageTransformedAt?: Date | number | null;
}

export interface WorkspacePickerListProps {
  workspaces: readonly PickableWorkspace[];
  pendingId: string | undefined;
  onPick: (workspaceId: string) => void;
  onCreate: () => void;
}

const LOGO_COLUMN = 40;

const WORKSPACE_ROW_ESTIMATE = 52;

export const WorkspacePickerList = ({
  workspaces,
  pendingId,
  onPick,
  onCreate,
}: WorkspacePickerListProps) => {
  const memberCounts = useOrgMemberCounts(workspaces.map((workspace) => workspace.id));
  const busy = pendingId !== undefined;
  const rowData = useMemo(
    () => ({ memberCounts, pendingId, onPick }),
    [memberCounts, pendingId, onPick],
  );

  return (
    <View className="flex-1 bg-background">
      <LegendList
        testID="pickOrgScreen"
        data={workspaces}
        extraData={rowData}
        keyExtractor={(workspace) => workspace.id}
        recycleItems
        estimatedItemSize={WORKSPACE_ROW_ESTIMATE}
        contentInsetAdjustmentBehavior="automatic"
        ListHeaderComponent={
          <Text className="px-4 pt-1 pb-3 text-muted-foreground text-sm">
            {m.mobile_pick_org_description()}
          </Text>
        }
        renderItem={({ item: workspace }) => {
          const count = memberCounts.get(workspace.id);
          const pending = pendingId === workspace.id;

          return (
            <ListRow
              testID="pickOrgRow"
              size="regular"
              title={workspace.name}
              subtitle={count === undefined ? undefined : m.mobile_pick_org_member_count({ count })}
              leading={
                <OrgLogo
                  id={workspace.id}
                  name={workspace.name}
                  uri={entityImageUri({
                    image: workspace.logo,
                    imageTransformedAt: workspace.imageTransformedAt,
                    context: "avatar",
                    width: avatarRung(40),
                  })}
                  size="md"
                />
              }
              leadingWidth={LOGO_COLUMN}
              trailing={pending ? <ActivityIndicator /> : undefined}
              chevron={!pending}
              onPress={busy ? undefined : () => onPick(workspace.id)}
            />
          );
        }}
        ListFooterComponent={
          <>
            <ListRow
              testID="pickOrgCreateWorkspace"
              title={m.sidebar_org_create_workspace()}
              leading={<Icon icon={CirclePlus} size={24} tone="label" />}
              leadingWidth={LOGO_COLUMN}
              separator={false}
              onPress={busy ? undefined : onCreate}
            />
            <Text className="px-4 pt-6 pb-8 text-muted-foreground text-sm">
              {m.auth_pick_org_help()}
            </Text>
          </>
        }
      />
    </View>
  );
};
