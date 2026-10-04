import type { ConnectNote } from "$lib/components/slackImport/partners/types";
import type { DraftOverview } from "./draftOverview.svelte";
import type { CirclePlacement } from "./types";
import { Option, pipe } from "effect";
import { isSharedChannel } from "./circleDraftGroup";

const noteAt = (
  overview: DraftOverview,
  placement: CirclePlacement,
): Option.Option<ConnectNote> => {
  if (placement.kind === "skipped") return Option.some("left");

  const circle = Option.filter(overview.circle(placement.key), ({ included }) => included);

  if (Option.isNone(circle)) return Option.some("left");
  if (placement.kind === "fold") return Option.some("folded");

  const together =
    overview.channelsIn(placement.key).length + overview.foldsIn(placement.key).length;
  const existing = circle.value.existingTeamId !== null;

  return together > 1 || existing ? Option.some("shares") : Option.none();
};

export const connectNote = (overview: DraftOverview, id: string) =>
  pipe(
    overview.channel(id),
    Option.filter(isSharedChannel),
    Option.flatMap(() => overview.placementOf(id)),
    Option.flatMap((placement) => noteAt(overview, placement)),
  );
