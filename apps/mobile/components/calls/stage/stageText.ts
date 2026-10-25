import type { CallOffRecordState } from "@/components/calls/stage/types";
import type { CallPerson } from "@/components/calls/types";
import { m } from "@reintersect/copy/messages";
import { CLOCK_HOUR_OPTIONS, clockTime } from "@/lib/calendarTime";

const DAY_AND_TIME = new Intl.DateTimeFormat(undefined, {
  weekday: "short",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  ...CLOCK_HOUR_OPTIONS,
});

const firstName = ({ name }: CallPerson) => name.split(" ")[0] || name;

export const presenceLine = (people: readonly CallPerson[]) => {
  const [first, second] = people.map(firstName);
  const count = people.length;

  if (count === 0 || first === undefined) return m.calls_doorway_nobody_in();
  if (count === 1) return m.calls_doorway_one_in({ name: first });
  if (count === 2 && second !== undefined) return m.calls_doorway_two_in({ first, second });

  return m.calls_doorway_first_and_others_in({ first, count: count - 1 });
};

export const startsLine = (startMs: number, nowMs: number) =>
  new Date(startMs).toDateString() === new Date(nowMs).toDateString()
    ? m.calls_doorway_starts_at({ time: clockTime(startMs) })
    : m.calls_doorway_starts_on({ when: DAY_AND_TIME.format(startMs) });

const pad = (value: number) => value.toString().padStart(2, "0");

export const formatElapsed = (elapsedMs: number) => {
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
};

export interface OffRecordLineOptions {
  readonly offRecord: CallOffRecordState | null;
  readonly selfMemberId: string;
  readonly names: ReadonlyMap<string, string>;
}

export const offRecordLine = ({ offRecord, selfMemberId, names }: OffRecordLineOptions) => {
  if (offRecord === null) return null;
  if (offRecord.byMemberId === selfMemberId)
    return m.calls_stage_off_record_notice_you({ noun: "call" });

  const name = offRecord.byMemberId === null ? undefined : names.get(offRecord.byMemberId);

  return name === undefined
    ? m.calls_stage_off_record_notice({ noun: "call" })
    : m.calls_stage_off_record_notice_by({ name, noun: "call" });
};
