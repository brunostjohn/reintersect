import type { NativeContextMenuItem } from "@/components/native/NativeContextMenu";
import type { LinkedPost, Resource } from "@/components/posts/postResourceRows";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { captureException } from "@sentry/react-native";
import * as Haptics from "expo-haptics";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { Clipboard, groupMenuItems } from "@/components/posts/PostHeader";
import { LINK_CHIPS, resourceChip, resourceTitle } from "@/components/posts/postResourceRows";
import { LedgerRow, ResourceChip, ResourceGlyph } from "@/components/posts/resourceLedger";
import { useCallResource } from "@/components/posts/useCallResource";
import { DASHBOARD_URL } from "@/lib/constants";

interface EntryActions {
  onOpen?: () => void;
  onUnlink: () => void;
  canManage: boolean;
}

const copyLink = (url: string) => {
  Clipboard?.setStringAsync(url)
    .then(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success))
    .catch(captureException);
};

const entryMenu = ({ onOpen, onUnlink, canManage }: EntryActions, url: string | undefined) => {
  const primary: NativeContextMenuItem[] = [
    ...(onOpen
      ? [{ label: m.common_actions_open(), icon: "arrow-up-right" as const, onPress: onOpen }]
      : []),
    ...(url !== undefined && Clipboard
      ? [
          {
            label: m.common_actions_copy_link(),
            icon: "link" as const,
            onPress: () => copyLink(url),
          },
        ]
      : []),
  ];
  const manage: NativeContextMenuItem[] = canManage
    ? [
        {
          destructive: true,
          label: m.circles_resource_unlink(),
          icon: "unlink",
          onPress: onUnlink,
        },
      ]
    : [];
  return groupMenuItems([primary, manage]);
};

export interface ResourceEntryProps extends EntryActions {
  row: Resource;
}

export const ResourceEntry = ({ row, ...actions }: ResourceEntryProps) => {
  const call = useCallResource(row);
  const title = call?.title ?? resourceTitle(row);
  const chip = resourceChip(row);
  const items = entryMenu(actions, row.resource?.url ?? undefined);

  return (
    <NativeContextMenu title={title} items={items}>
      <LedgerRow
        testID="postResourceRow"
        label={title}
        role="link"
        leading={<ResourceGlyph provider={row.provider} />}
        onPress={actions.onOpen}
        trailing={<ResourceChip kind={chip.kind} label={chip.label()} testID="postResourceChip" />}
        menu={{ label: m.circles_resource_actions_label({ name: title }), items }}
      >
        <Text numberOfLines={1} className="text-[13px] text-foreground leading-5">
          {title}
        </Text>
        {call?.when === undefined ? null : (
          <Text numberOfLines={1} className="text-muted-foreground text-xs leading-4 tabular-nums">
            {call.when}
          </Text>
        )}
      </LedgerRow>
    </NativeContextMenu>
  );
};

export interface LinkEntryProps extends EntryActions {
  row: LinkedPost;
}

export const LinkEntry = ({ row, ...actions }: LinkEntryProps) => {
  const chip = LINK_CHIPS[row.direction];
  const items = entryMenu(
    actions,
    `${DASHBOARD_URL}/circles/${row.circleSlug}/conversation/${row.postId}`,
  );
  const reason = row.direction === "related" ? row.link.reason : null;

  return (
    <NativeContextMenu title={row.title} items={items}>
      <LedgerRow
        testID="postLinkRow"
        label={row.title}
        role="link"
        leading={null}
        onPress={actions.onOpen}
        trailing={<ResourceChip kind={chip.kind} label={chip.label()} testID="postLinkChip" />}
        menu={{ label: m.circles_resource_actions_label({ name: row.title }), items }}
      >
        <Text numberOfLines={1} className="text-[13px] text-muted-foreground leading-5">
          {[row.emoji, row.circle].filter(Boolean).join(" ")}
        </Text>
        <Text numberOfLines={2} className="text-[13px] text-foreground leading-5">
          {row.title}
        </Text>
        {reason ? (
          <Text numberOfLines={1} className="text-[12px] text-muted-foreground leading-4">
            {reason}
          </Text>
        ) : null}
      </LedgerRow>
    </NativeContextMenu>
  );
};
