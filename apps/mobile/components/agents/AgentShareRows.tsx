import type { QueryResultType } from "@reintersect/database/zero";
import type { PublicLinkSource } from "@reintersect/effect/publicLinks";
import type { queries } from "@reintersect/zero";
import type { StagedShare } from "@/components/agents/agentShareOptions";
import { m } from "@reintersect/copy/messages";
import { Text } from "@reintersect/ui-react-native";
import { Globe, X } from "lucide-react-native";
import { Pressable, View } from "react-native";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { stagedShareKey } from "@/components/agents/agentShareOptions";
import { Icon } from "@/components/native/Icon";
import { InsetGroup } from "@/components/native/InsetGroup";
import { ListRow } from "@/components/native/ListRow";
import { usePublicLink } from "@/hooks/publicLinks/usePublicLink";
import { memberDisplayName } from "@/lib/people";

type Conversation = NonNullable<QueryResultType<typeof queries.ai.conversation>>;
type ShareKind = "people" | "circles";

const LEADING_WIDTH = 28;

const CircleDisc = ({ emoji, size = 28 }: { emoji: string | null | undefined; size?: number }) => (
  <View
    className="items-center justify-center rounded-full bg-muted"
    style={{ width: size, height: size }}
  >
    <Text style={{ fontSize: size * 0.55, lineHeight: size * 0.75 }}>{emoji ?? "#"}</Text>
  </View>
);

const entryName = (entry: StagedShare) =>
  entry.kind === "member" ? memberDisplayName(entry.user ?? undefined) : entry.name;

const entryAvatar = (entry: StagedShare) =>
  entry.kind === "member" ? (
    <AvatarWrapper memberId={entry.memberId} className="size-7" />
  ) : (
    <CircleDisc emoji={entry.emoji} />
  );

const Caption = ({ children }: { children: string }) => (
  <Text className="text-footnote text-muted-foreground">{children}</Text>
);

const RemoveButton = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    onPress={onPress}
    hitSlop={8}
    className="size-9 items-center justify-center rounded-full active:bg-accent"
  >
    <Icon icon={X} size={17} tone="secondary" />
  </Pressable>
);

export interface ShareAccessGroupProps {
  conversation: Conversation;
  myMemberId?: string;
  canEdit: boolean;
  onUnshare: (id: string, kind: ShareKind) => void;
}

export const ShareAccessGroup = ({
  conversation,
  myMemberId,
  canEdit,
  onUnshare,
}: ShareAccessGroupProps) => {
  const circles = conversation.sharedWithCircles.filter((grant) => grant.team);
  const members = conversation.sharedWithMembers;
  const rows = 1 + circles.length + members.length;

  return (
    <InsetGroup header={m.agents_share_in_this_conversation()} className="mt-6">
      <ListRow
        testID="shareAccessRow"
        title={memberDisplayName(conversation.member?.user)}
        leading={<AvatarWrapper memberId={conversation.memberId} className="size-7" />}
        leadingWidth={LEADING_WIDTH}
        trailing={<Caption>{m.common_labels_owner()}</Caption>}
        separator={rows > 1}
      />
      {circles.map((grant, index) => {
        const name = grant.team?.name ?? m.common_labels_circle();
        return (
          <ListRow
            key={grant.id}
            testID="shareAccessRow"
            title={name}
            leading={<CircleDisc emoji={grant.team?.emoji} />}
            leadingWidth={LEADING_WIDTH}
            trailing={
              canEdit ? (
                <RemoveButton
                  label={m.agents_share_stop_sharing_with({ name })}
                  onPress={() => onUnshare(grant.teamId, "circles")}
                />
              ) : (
                <Caption>{m.common_labels_circle()}</Caption>
              )
            }
            separator={index < circles.length - 1 || members.length > 0}
          />
        );
      })}
      {members.map((grant, index) => {
        const name = memberDisplayName(grant.member?.user);
        const caption =
          grant.memberId === myMemberId ? <Caption>{m.common_labels_you()}</Caption> : undefined;
        return (
          <ListRow
            key={grant.id}
            testID="shareAccessRow"
            title={name}
            leading={<AvatarWrapper memberId={grant.memberId} className="size-7" />}
            leadingWidth={LEADING_WIDTH}
            trailing={
              canEdit ? (
                <RemoveButton
                  label={m.agents_share_stop_sharing_with({ name })}
                  onPress={() => onUnshare(grant.memberId, "people")}
                />
              ) : (
                caption
              )
            }
            separator={index < members.length - 1}
          />
        );
      })}
    </InsetGroup>
  );
};

export interface PublicLinkShareGroupProps {
  source: PublicLinkSource;
  onOpen: () => void;
}

export const PublicLinkShareGroup = ({ source, onOpen }: PublicLinkShareGroupProps) => {
  const { link, ready, shareable } = usePublicLink(source);
  const on = link !== undefined;
  const state = on ? m.public_links_chat_row_on() : m.public_links_chat_row_off();

  if (!(on || (ready && shareable))) return null;

  return (
    <InsetGroup className="mt-6">
      <ListRow
        testID="sharePublicLinkRow"
        title={m.public_links_chat_row()}
        accessibilityLabel={[m.public_links_chat_row(), state].join(", ")}
        leading={<Icon icon={Globe} size={18} tone="secondary" />}
        leadingWidth={LEADING_WIDTH}
        trailing={<Caption>{state}</Caption>}
        chevron={shareable}
        onPress={shareable ? onOpen : undefined}
      />
    </InsetGroup>
  );
};

export interface ShareResultGroupProps {
  title: string;
  entries: readonly StagedShare[];
  granted?: boolean;
  onSelect?: (entry: StagedShare) => void;
}

export const ShareResultGroup = ({
  title,
  entries,
  granted = false,
  onSelect,
}: ShareResultGroupProps) =>
  entries.length === 0 ? null : (
    <InsetGroup header={title} className="mt-6">
      {entries.map((entry, index) => (
        <ListRow
          key={stagedShareKey(entry)}
          testID={`agentShareCandidate-${stagedShareKey(entry)}`}
          title={entryName(entry)}
          leading={entryAvatar(entry)}
          leadingWidth={LEADING_WIDTH}
          separator={index < entries.length - 1}
          onPress={granted || !onSelect ? undefined : () => onSelect(entry)}
        />
      ))}
    </InsetGroup>
  );

export interface StagedSharesProps {
  entries: readonly StagedShare[];
  onRemove: (entry: StagedShare) => void;
}

export const StagedShares = ({ entries, onRemove }: StagedSharesProps) =>
  entries.length === 0 ? null : (
    <View className="mx-4 mt-3 flex-row flex-wrap gap-2">
      {entries.map((entry) => {
        const name = entryName(entry);
        return (
          <Pressable
            key={stagedShareKey(entry)}
            accessibilityRole="button"
            accessibilityLabel={m.agents_share_remove_staged({ name })}
            onPress={() => onRemove(entry)}
            className="h-8 flex-row items-center gap-1.5 rounded-full bg-muted pr-2.5 pl-1 active:opacity-70"
          >
            {entry.kind === "member" ? (
              <AvatarWrapper memberId={entry.memberId} className="size-6" />
            ) : (
              <CircleDisc emoji={entry.emoji} size={24} />
            )}
            <Text className="text-[15px]">{name}</Text>
            <Icon icon={X} size={13} tone="secondary" />
          </Pressable>
        );
      })}
    </View>
  );
