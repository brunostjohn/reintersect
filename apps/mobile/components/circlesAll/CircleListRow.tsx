import type { OwnConnectPeer } from "@reintersect/connect-svelte/connectIdentity";
import type { Favourites } from "@/components/home/homeMenuSections";
import type { CircleRowLine } from "./circlesAllRows";
import type { CircleEntry } from "./types";
import type { CirclePins } from "./useCirclePins";
import type { CircleStreamsLookup } from "./useCircleStreams";
import { connectIdentity } from "@reintersect/connect-svelte/connectIdentity";
import { m } from "@reintersect/copy/messages";
import { useRouter } from "expo-router";
import { memo } from "react";
import { View } from "react-native";
import { useCircleOpenIntent } from "@/components/circleChat/useCircleChatIntent";
import { circleConnectionMark } from "@/components/connect/circleConnectionMark";
import { sameEntryRowProps } from "@/components/lists/rowEquality";
import { NativeContextMenu } from "@/components/native/NativeContextMenu";
import { RowMenuButton, RowTitle, SelectableRow } from "./AllListRowParts";
import { CircleListLeading, CircleListMarks } from "./CircleListParts";
import { useCircleMenuItems } from "./useCircleMenuItems";

export interface CircleRowContext {
  readonly now: number;
  readonly selecting: boolean;
  readonly chatEnabled: boolean;
  readonly favourites: Favourites;
  readonly pins: CirclePins;
  readonly connectPeers: ReadonlyMap<string, OwnConnectPeer>;
  readonly streamsOf: CircleStreamsLookup;
  readonly onToggleSelect: (teamId: string) => void;
  readonly onCustomMute: (teamSlug: string) => void;
}

export interface CircleListRowProps {
  entry: CircleEntry;
  selected: boolean;
  context: CircleRowContext;
}

const lineText = (line: CircleRowLine) => {
  if (line.kind === "waiting") {
    return line.title === null
      ? m.circles_all_reason_waiting_many({ count: line.count })
      : m.circles_all_reason_waiting({ title: line.title });
  }
  if (line.kind === "mentioned") return m.circles_all_reason_mentioned({ count: line.count });
  if (line.kind === "people" && line.others > 0) {
    return m.circles_all_discover_people({ name: line.name, count: line.others });
  }
  if (line.kind === "people") return m.circles_all_discover_person({ name: line.name });
  if (line.kind === "new" && line.count > 0) return m.circles_all_reason_new({ count: line.count });
  if (line.kind === "new") return m.circles_all_new_activity();

  return undefined;
};

const CircleListRowView = ({ entry, selected, context }: CircleListRowProps) => {
  const router = useRouter();
  const preloadOpen = useCircleOpenIntent(context.chatEnabled);
  const { signal, line } = entry;
  const { team, teamId } = signal;
  const { selecting } = context;
  const menuItems = useCircleMenuItems({
    chatEnabled: context.chatEnabled,
    favourites: context.favourites,
    pins: context.pins,
    signal,
    streams: context.streamsOf(teamId),
    ambientUnread: signal.hasNew,
    onCustomMute: () => context.onCustomMute(team.slug),
  });
  const connectPeer = context.connectPeers.get(teamId);
  const connection = connectPeer ? connectIdentity(connectPeer) : undefined;
  const counterpart = connection?.counterpart;
  const name = counterpart?.displayName ?? team.name;
  const actionable = !selecting;

  const press = () => {
    if (selecting) {
      context.onToggleSelect(teamId);
      return;
    }
    router.push(`/circle/${team.slug}`);
  };

  return (
    <NativeContextMenu items={actionable ? menuItems : []} title={team.name}>
      <SelectableRow
        testID="circlesAllRow"
        label={name}
        selectLabel={m.circles_all_select_circle({ name: team.name })}
        selecting={selecting}
        selected={selected}
        onPress={press}
        onPressIn={actionable ? () => preloadOpen(signal) : undefined}
      >
        <View className="min-w-0 flex-1 flex-row items-center gap-3 py-2">
          <CircleListLeading emoji={team.emoji} counterpart={counterpart} />
          <RowTitle
            name={name}
            reason={lineText(line)}
            strong={!signal.muted && (signal.hasNew || line.kind === "waiting")}
            muted={signal.muted}
          />
          <CircleListMarks
            signal={signal}
            mark={circleConnectionMark({ connection, external: team.external })}
            showNotJoined={!signal.joined && team.visibility === "public"}
            now={context.now}
          />
        </View>
        {actionable ? (
          <RowMenuButton
            items={menuItems}
            title={team.name}
            accessibilityLabel={m.circles_all_row_options({ name: team.name })}
          />
        ) : null}
      </SelectableRow>
    </NativeContextMenu>
  );
};

export const CircleListRow = memo(CircleListRowView, sameEntryRowProps);
