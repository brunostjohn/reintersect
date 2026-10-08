import type { ChatRosterPeer } from "./chatRoster";
import { m } from "@reintersect/copy/messages";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { Fragment } from "react";
import { View } from "react-native";
import { SettingsItem } from "@/components/settings/SettingsItem";
import { ROSTER_COPY, rosterFrozenDate } from "./chatRoster";
import { ExternalPersonAvatar } from "./ExternalPersonAvatar";
import { PeerKindGlyph } from "./PeerKindGlyph";

const AVATAR_SIZE = 28;

export interface ChatRosterSectionProps {
  teamId: string;
  peer: ChatRosterPeer;
  search: string;
  limit: number;
}

const Note = ({ children }: { children: string }) => (
  <Text className="text-[13px] text-muted-foreground leading-5">{children}</Text>
);

export const ChatRosterSection = ({ teamId, peer, search, limit }: ChatRosterSectionProps) => {
  const term = search.trim();
  const synced = peer.syncedAt !== null;
  const [rows, details] = useQuery(
    synced && queries.connect.roster({ limit, peerId: peer.id, search: term || undefined, teamId }),
  );
  const members = rows ?? [];
  const settled = details.type === "complete";
  const copy = ROSTER_COPY[peer.provider];

  const body = () => {
    if (!synced) return peer.live ? <Note>{copy.syncing()}</Note> : null;
    if (members.length > 0) {
      return (
        <View
          className="overflow-hidden rounded-xl border border-border"
          style={{ borderCurve: "continuous" }}
        >
          {members.map((member, index) => (
            <Fragment key={member.id}>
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
              {index < members.length - 1 ? <View className="ml-[60px] h-px bg-border" /> : null}
            </Fragment>
          ))}
        </View>
      );
    }
    if (details.type === "error") return <Note>{m.connect_roster_load_failed()}</Note>;
    if (!settled) return null;
    if (term.length > 0) return <Note>{m.common_feedback_no_matches_for({ query: term })}</Note>;

    return <Note>{m.connect_roster_empty()}</Note>;
  };

  return (
    <View testID="chatRosterSection" className="mx-4 mt-8 gap-3">
      <View className="flex-row items-center gap-2">
        <PeerKindGlyph kind={peer.provider} size={14} />
        <Text
          accessibilityRole="header"
          numberOfLines={1}
          className="min-w-0 shrink font-medium text-[15px] leading-5"
        >
          {copy.title({ name: peer.displayName })}
        </Text>
        {synced && peer.rosterCount > 0 ? (
          <Text className="ml-auto shrink-0 text-[13px] text-muted-foreground tabular-nums">
            {m.connect_roster_count({ count: peer.rosterCount })}
          </Text>
        ) : null}
      </View>
      {peer.frozenAt === null ? null : (
        <Note>{m.connect_roster_frozen({ date: rosterFrozenDate(peer.frozenAt) })}</Note>
      )}
      {body()}
    </View>
  );
};
