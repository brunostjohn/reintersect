import type { QueryResultType } from "@reintersect/database/zero";
import type {
  CardEdge,
  ChatRosterNote,
  ChatRosterResult,
} from "@/components/circles/settings/types";
import type { ChatRosterPeer } from "./chatRoster";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { cn, Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { useEffect } from "react";
import { View } from "react-native";
import { SettingsItem } from "@/components/settings/SettingsItem";
import { ROSTER_COPY, rosterFrozenDate } from "./chatRoster";
import { ExternalPersonAvatar } from "./ExternalPersonAvatar";
import { PeerKindGlyph } from "./PeerKindGlyph";

const AVATAR_SIZE = 28;

const NO_ROWS: ReadonlyArray<ChatRosterRow> = [];

export type ChatRosterRow = QueryResultType<typeof queries.connect.roster>[number];

export interface ChatRosterSourceProps {
  teamId: string;
  peer: ChatRosterPeer;
  search: string;
  limit: number;
  onResult: (peerId: string, result: ChatRosterResult<ChatRosterRow>) => void;
}

export const ChatRosterSource = ({
  teamId,
  peer,
  search,
  limit,
  onResult,
}: ChatRosterSourceProps) => {
  const [rows, details] = useQuery(
    peer.syncedAt !== null &&
      queries.connect.roster({ limit, peerId: peer.id, search: search || undefined, teamId }),
  );
  const shown = rows ?? NO_ROWS;
  const status = details.type;

  useEffect(() => {
    onResult(peer.id, { rows: shown, status });
  }, [onResult, peer.id, shown, status]);

  return null;
};

export const ChatRosterHeader = ({ peer }: { peer: ChatRosterPeer }) => (
  <View testID="chatRosterSection" className="mx-4 mt-8 flex-row items-center gap-2">
    <PeerKindGlyph kind={peer.provider} size={14} />
    <Text
      accessibilityRole="header"
      numberOfLines={1}
      className="min-w-0 shrink font-medium text-[15px] leading-5"
    >
      {ROSTER_COPY[peer.provider].title({ name: peer.displayName })}
    </Text>
    {peer.syncedAt !== null && peer.rosterCount > 0 ? (
      <Text className="ml-auto shrink-0 text-[13px] text-muted-foreground tabular-nums">
        {m.connect_roster_count({ count: peer.rosterCount })}
      </Text>
    ) : null}
  </View>
);

const noteText = (peer: ChatRosterPeer, note: ChatRosterNote) => {
  if (note.kind === "syncing") return ROSTER_COPY[peer.provider].syncing();
  if (note.kind === "frozen")
    return m.connect_roster_frozen({ date: rosterFrozenDate(note.frozenAt) });
  if (note.kind === "failed") return m.connect_roster_load_failed();
  if (note.kind === "noMatches") return m.common_feedback_no_matches_for({ query: note.term });

  return m.connect_roster_empty();
};

export interface ChatRosterNoteRowProps {
  peer: ChatRosterPeer;
  note: ChatRosterNote;
}

export const ChatRosterNoteRow = ({ peer, note }: ChatRosterNoteRowProps) => (
  <Text className="mx-4 mt-3 text-[13px] text-muted-foreground leading-5">
    {noteText(peer, note)}
  </Text>
);

export interface ChatRosterMemberRowProps {
  member: ChatRosterRow;
  edge: CardEdge;
}

export const ChatRosterMemberRow = ({ member, edge }: ChatRosterMemberRowProps) => {
  const leads = edge === "only" || edge === "first";
  const ends = edge === "only" || edge === "last";

  return (
    <View
      className={cn(
        "mx-4 overflow-hidden border-border border-x",
        leads && "mt-3 rounded-t-xl border-t",
        ends && "rounded-b-xl border-b",
      )}
      style={{ borderCurve: "continuous" }}
    >
      <SettingsItem
        testID={`chatRosterRow-${member.id}`}
        title={member.displayName}
        leading={
          <ExternalPersonAvatar
            id={member.actorId ?? member.id}
            name={member.displayName}
            imageUrl={member.avatarUrl}
            size={AVATAR_SIZE}
          />
        }
        leadingWidth={AVATAR_SIZE}
      />
      {ends ? null : <View className="ml-[60px] h-px bg-border" />}
    </View>
  );
};
