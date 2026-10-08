import type { AppStream } from "@/components/circles/types";
import { m } from "@reintersect/copy/messages";
import { InsetGroup } from "@/components/native/InsetGroup";
import { GroupedSwitchRow } from "@/components/settings/GroupedRows";

export interface CircleNotificationStreamsProps {
  streams: ReadonlyArray<AppStream>;
  overrides: ReadonlyMap<string, boolean>;
  pending: boolean;
  onToggle: (streamId: string, subscribed: boolean) => void;
}

export const CircleNotificationStreams = ({
  streams,
  overrides,
  pending,
  onToggle,
}: CircleNotificationStreamsProps) => {
  const activeStreams = streams.filter((stream) => stream.revokedAt === null);
  if (activeStreams.length === 0) return null;

  return (
    <InsetGroup
      header={m.circles_apps_label()}
      footer={m.settings_circle_apps_subscriptions_description()}
    >
      {activeStreams.map((stream, index) => (
        <GroupedSwitchRow
          key={stream.id}
          label={stream.name}
          value={overrides.get(stream.id) ?? stream.subscriptions?.subscribed ?? true}
          disabled={pending}
          separator={index < activeStreams.length - 1}
          onValueChange={(subscribed) => onToggle(stream.id, subscribed)}
        />
      ))}
    </InsetGroup>
  );
};
