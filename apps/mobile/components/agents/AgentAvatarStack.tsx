import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import { m } from "@reintersect/copy/messages";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { EmojiText, Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { AvatarImage } from "@/components/AvatarImage";
import { Facehash, facehashInitials } from "@/components/Facehash";
import { avatarRung, entityImageUri } from "@/lib/apolloCdn";

type Conversation = QueryResultType<typeof queries.ai.conversations>[number];

interface StackUser {
  firstName?: string | null;
  lastName?: string | null;
  image?: string | null;
  imageTransformedAt?: number | null;
}

type StackEntry =
  | { kind: "member"; id: string; user: StackUser | null }
  | { kind: "circle"; id: string; emoji: string | null; name: string };

const MAX_VISIBLE = 3;
const DISC =
  "size-[26px] items-center justify-center overflow-hidden rounded-full border-2 border-background";

export const conversationShareCount = (conversation: Conversation) =>
  conversation.sharedWithMembers.length + conversation.sharedWithCircles.length;

const shareEntries = (conversation: Conversation): StackEntry[] => [
  ...(conversation.member
    ? [
        {
          kind: "member" as const,
          id: conversation.memberId,
          user: conversation.member.user ?? null,
        },
      ]
    : []),
  ...conversation.sharedWithCircles.flatMap((grant) =>
    grant.team
      ? [
          {
            kind: "circle" as const,
            id: grant.teamId,
            emoji: grant.team.emoji ?? null,
            name: grant.team.name,
          },
        ]
      : [],
  ),
  ...conversation.sharedWithMembers.map((grant) => ({
    kind: "member" as const,
    id: grant.memberId,
    user: grant.member?.user ?? null,
  })),
];

const MemberDisc = ({ id, user }: { id: string; user: StackUser | null }) => {
  const name = userDisplayName(user ?? undefined, "");

  return (
    <AvatarImage
      uri={entityImageUri({
        image: user?.image,
        imageTransformedAt: user?.imageTransformedAt,
        context: "avatar",
        width: avatarRung(26),
      })}
      label={name}
      fallback={<Facehash id={id} initials={facehashInitials(name)} />}
      className={DISC}
    />
  );
};

export const AgentAvatarStack = ({ conversation }: { conversation: Conversation }) => {
  const entries = shareEntries(conversation);
  const overflow = Math.max(0, entries.length - MAX_VISIBLE);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={m.agents_row_shared_with_participants({
        count: conversationShareCount(conversation),
      })}
      className="-my-[3px] flex-row items-center"
    >
      {entries.slice(0, MAX_VISIBLE).map((entry, index) => (
        <View key={`${entry.kind}:${entry.id}`} className={index === 0 ? undefined : "-ml-2.5"}>
          {entry.kind === "member" ? (
            <MemberDisc id={entry.id} user={entry.user} />
          ) : (
            <View className={`${DISC} bg-muted`}>
              <EmojiText size={13}>{entry.emoji ?? "#"}</EmojiText>
            </View>
          )}
        </View>
      ))}
      {overflow > 0 ? (
        <View className={`-ml-2.5 ${DISC} bg-muted`}>
          <Text className="font-medium text-[11px] text-muted-foreground tabular-nums">
            {`+${overflow}`}
          </Text>
        </View>
      ) : null}
    </View>
  );
};
