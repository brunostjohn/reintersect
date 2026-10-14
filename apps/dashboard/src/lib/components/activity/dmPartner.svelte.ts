import type { ActivityEntry, ActivityPersonView } from "./types";
import { queries } from "@reintersect/zero";
import { Option, pipe } from "effect";
import { useZeroQuery } from "$lib/components/zero";
import { activityPersonOf } from "./activityEntry";

type DmEntry = Pick<ActivityEntry, "subjectKind" | "subjectId" | "actor">;

export const useDmPartner = (entry: () => DmEntry) => {
  const actorIsPartner = $derived(entry().actor?.id === entry().subjectId);
  const query = useZeroQuery(() =>
    entry().subjectKind === "dm" && !actorIsPartner
      ? queries.people.person({ memberId: entry().subjectId })
      : undefined,
  );
  const partner = $derived.by((): ActivityPersonView | null => {
    if (entry().subjectKind !== "dm") return null;
    if (actorIsPartner) return entry().actor;

    return pipe(
      Option.fromNullable(query.current),
      Option.flatMap(activityPersonOf),
      Option.getOrNull,
    );
  });

  return {
    get current() {
      return partner;
    },
  };
};
