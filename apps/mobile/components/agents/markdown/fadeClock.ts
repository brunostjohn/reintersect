import { STREAM_FRAME_MS } from "@/lib/agents/streamFade";

type Wake = () => void;

interface Alarm {
  timer: ReturnType<typeof setTimeout> | undefined;
  at: number;
}

const FRAME_SLACK_MS = STREAM_FRAME_MS / 2;

const sleepers = new Map<Wake, number>();

const alarm: Alarm = { timer: undefined, at: Number.POSITIVE_INFINITY };

const ring = () => {
  const now = Date.now();
  const woken = [...sleepers].flatMap(([wake, at]) => (at <= now + FRAME_SLACK_MS ? [wake] : []));

  for (const wake of woken) sleepers.delete(wake);
  alarm.timer = undefined;
  alarm.at = Number.POSITIVE_INFINITY;
  setAlarm();
  for (const wake of woken) wake();
};

const setAlarm = () => {
  const at = Math.min(...sleepers.values());

  if (at >= alarm.at) return;
  clearTimeout(alarm.timer);
  alarm.at = at;
  alarm.timer = setTimeout(ring, Math.max(0, at - Date.now()));
};

export const wakeAfterFrame = (wake: Wake) => {
  sleepers.set(wake, Date.now() + STREAM_FRAME_MS);
  setAlarm();

  return () => {
    sleepers.delete(wake);
  };
};
