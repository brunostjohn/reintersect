import { Duration, Option } from "effect";
import { useCalendars } from "expo-localization";
import { useFeatureFlagResult } from "posthog-react-native";
import { useEffect, useState } from "react";
import { dev } from "@/lib/constants";
import { posthog } from "@/lib/posthog";
import { formatZonedTime, showsLocalTime } from "./localTime";

const LOCAL_TIME_TICK = Duration.seconds(15);

interface MemberLocalTimeOptions {
  readonly isSelf: boolean;
  readonly timeZone: string | null;
}

export const useMemberLocalTime = ({ isSelf, timeZone }: MemberLocalTimeOptions) => {
  const flag = useFeatureFlagResult("memoryExtras", posthog);
  const memoryFacts = dev || (flag?.variant ?? flag?.enabled) === true;
  const viewerTimeZone = useCalendars()[0]?.timeZone ?? null;
  const shown = showsLocalTime({ memoryFacts, isSelf, timeZone, viewerTimeZone });
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    if (!shown) return undefined;

    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), Duration.toMillis(LOCAL_TIME_TICK));

    return () => clearInterval(timer);
  }, [shown]);

  if (!shown || timeZone === null) return null;

  return Option.getOrNull(formatZonedTime({ time: now, timeZone }));
};
