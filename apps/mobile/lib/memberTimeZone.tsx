import { useQuery, useZero } from "@reintersect/database/zero/react";
import { mutators, queries } from "@reintersect/zero";
import { useCalendars } from "expo-localization";
import { useEffect } from "react";
import { runMutation } from "@/lib/runMutation";

export const MemberTimeZoneBridge = () => {
  const z = useZero();
  const [member] = useQuery(queries.people.meMember());
  const timeZone = useCalendars()[0]?.timeZone;

  useEffect(() => {
    if (!(member && timeZone) || member.timeZone === timeZone) return;
    runMutation(z.mutate(mutators.member.setTimeZone({ timeZone })), { silent: true });
  }, [member, timeZone, z]);

  return null;
};
