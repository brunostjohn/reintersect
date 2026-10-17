import type { AgentListConversation } from "./types";
import { m } from "@reintersect/copy/messages";
import { userDisplayName } from "@reintersect/effect/clientUtils";
import { cn, EmojiText, Text } from "@reintersect/ui-react-native";
import { View } from "react-native";
import { AvatarImage } from "@/components/AvatarImage";
import { Facehash, facehashInitials } from "@/components/Facehash";
import { avatarRung, entityImageUri } from "@/lib/apolloCdn";

type ShareFacts = Pick<
  AgentListConversation,
  "memberId" | "member" | "sharedWithCircles" | "sharedWithMembers"
>;

interface FaceUser {
  firstName?: string | null;
  lastName?: string | null;
  image?: string | null;
  imageTransformedAt?: number | null;
}

type FaceEntry =
  | { kind: "member"; id: string; user: FaceUser | null }
  | { kind: "circle"; id: string; emoji: string | null };

const MAX_VISIBLE = 3;
const CIRCLE_EMOJI_SIZE = 10;
const DISC =
  "size-6 items-center justify-center overflow-hidden rounded-full border-2 border-background";

export const conversationSharedWithCount = (conversation: ShareFacts) =>
  conversation.sharedWithMembers.length + conversation.sharedWithCircles.length;

const shareEntries = (conversation: ShareFacts): FaceEntry[] => [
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
      ? [{ kind: "circle" as const, id: grant.teamId, emoji: grant.team.emoji ?? null }]
      : [],
  ),
  ...conversation.sharedWithMembers.map((grant) => ({
    kind: "member" as const,
    id: grant.memberId,
    user: grant.member?.user ?? null,
  })),
];

const MemberFace = ({ id, user }: { id: string; user: FaceUser | null }) => {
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

const Face = ({ entry }: { entry: FaceEntry }) =>
  entry.kind === "member" ? (
    <MemberFace id={entry.id} user={entry.user} />
  ) : (
    <View className={cn(DISC, "bg-muted")}>
      <EmojiText size={CIRCLE_EMOJI_SIZE}>{entry.emoji ?? "#"}</EmojiText>
    </View>
  );

export const ShareFaces = ({ conversation }: { conversation: ShareFacts }) => {
  const entries = shareEntries(conversation);
  const overflow = Math.max(0, entries.length - MAX_VISIBLE);

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={m.agents_row_shared_with_participants({
        count: conversationSharedWithCount(conversation),
      })}
      className="flex-row items-center"
    >
      {entries.slice(0, MAX_VISIBLE).map((entry, index) => (
        <View key={`${entry.kind}:${entry.id}`} className={index === 0 ? undefined : "-ml-3"}>
          <Face entry={entry} />
        </View>
      ))}
      {overflow > 0 ? (
        <View className={cn(DISC, "-ml-3 bg-muted")}>
          <Text className="font-medium text-[10px] text-muted-foreground tabular-nums">
            {`+${overflow}`}
          </Text>
        </View>
      ) : null}
    </View>
  );
};
