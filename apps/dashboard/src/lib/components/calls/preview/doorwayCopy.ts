import { m } from "@reintersect/copy/messages";
import { formatCallStart } from "$lib/components/calls/stage/callTime";

interface PresenceName {
  readonly name: string;
  readonly room?: boolean;
}

export const doorwayName = ({ name, room }: PresenceName) =>
  room === true ? m.calls_room_grouped_name({ name }) : name;

const presenceName = ({ name, room }: PresenceName) =>
  doorwayName({ name: name.split(" ")[0] || name, room });

export const presenceLine = (people: readonly PresenceName[], count: number) => {
  const [first, second] = people.map(presenceName);

  if (count <= 0) return m.calls_doorway_nobody_in();
  if (first === undefined) return m.calls_doorway_count_in({ count });
  if (count === 1) return m.calls_doorway_one_in({ name: first });
  if (count === 2 && second !== undefined) return m.calls_doorway_two_in({ first, second });

  return m.calls_doorway_first_and_others_in({ first, count: count - 1 });
};

export const startsLine = (startMs: number, nowMs: number) => {
  const sameDay = new Date(startMs).toDateString() === new Date(nowMs).toDateString();
  const when = formatCallStart(startMs, nowMs);

  return sameDay ? m.calls_doorway_starts_at({ time: when }) : m.calls_doorway_starts_on({ when });
};

export const hardwareHint = (permissionDenied: boolean, deviceCount: number) => {
  if (permissionDenied) return m.calls_doorway_permission_hint();
  if (deviceCount === 0) return m.calls_doorway_no_devices_hint();

  return null;
};
