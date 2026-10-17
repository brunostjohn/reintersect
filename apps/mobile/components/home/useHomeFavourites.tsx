import type { CircleMuteTarget } from "@/components/circlesAll/CircleMuteSheet";
import type { CircleStreamsLookup } from "@/components/circlesAll/useCircleStreams";
import type { ReorderMove, ReorderRow } from "@/components/home/FavouriteReorderList";
import type { FavouritePins } from "@/components/home/HomeFavouriteRow";
import type { Favourites } from "@/components/home/homeMenuSections";
import type { StatusCustomEmojiLookup } from "@/components/peopleAll/useStatusCustomEmoji";
import { useState } from "react";
import { CircleMuteSheet } from "@/components/circlesAll/CircleMuteSheet";
import { useCirclePins } from "@/components/circlesAll/useCirclePins";
import { useCircleSignals } from "@/components/circlesAll/useCircleSignals";
import { useCircleStreams } from "@/components/circlesAll/useCircleStreams";
import {
  FavouriteLeading,
  favouriteTitle,
  isRenderableFavourite,
} from "@/components/home/HomeFavouriteRow";
import { usePersonPins } from "@/components/peopleAll/usePersonPins";
import { usePersonSignals } from "@/components/peopleAll/usePersonSignals";
import { useStatusCustomEmoji } from "@/components/peopleAll/useStatusCustomEmoji";
import { useUnreadCounts } from "@/hooks/useUnreadCounts";
import { haptics } from "@/lib/haptics";
import { usePinnedSignals } from "./usePinnedSignals";

export interface HomeFavouriteRows {
  readonly favourites: Favourites;
  readonly circleCounts: Readonly<Record<string, number>>;
  readonly circleStreams: CircleStreamsLookup;
  readonly customEmojiById: StatusCustomEmojiLookup;
  readonly pins: FavouritePins;
  readonly reorderRows: ReadonlyArray<ReorderRow>;
  readonly onReorder: (change: ReorderMove) => void;
  readonly onStep: (id: string, direction: "up" | "down") => void;
}

export const useHomeFavourites = (actions: Favourites) => {
  const { circleCounts } = useUnreadCounts();
  const { rows, details, move, reorder } = actions;
  const favourites = rows.filter(isRenderableFavourite);
  const [editing, setEditing] = useState(false);
  const [muteTarget, setMuteTarget] = useState<CircleMuteTarget | null>(null);
  const circleSignals = useCircleSignals();
  const personSignals = usePersonSignals();
  const circleStreams = useCircleStreams();
  const customEmojiById = useStatusCustomEmoji();
  const circlePins = useCirclePins(usePinnedSignals(circleSignals.signals, ({ teamId }) => teamId));
  const personPins = usePersonPins(
    usePinnedSignals(personSignals.signals, ({ personId }) => personId),
  );
  const pins: FavouritePins = {
    circles: circlePins,
    people: personPins,
    onCustomMute: (teamSlug) => setMuteTarget({ teamSlugs: [teamSlug] }),
  };
  const reorderable = favourites.length > 1;
  const favouriteRows: HomeFavouriteRows = {
    favourites: actions,
    circleCounts,
    circleStreams,
    customEmojiById,
    pins,
    reorderRows: favourites.map((favourite) => ({
      id: favourite.id,
      leading: <FavouriteLeading favourite={favourite} />,
      title: favouriteTitle(favourite),
    })),
    onReorder: (change) => reorder({ ...change, method: "drag" }),
    onStep: (id, direction) => move(id, direction),
  };

  return {
    favourites,
    failed: details.type === "error",
    reorderable,
    editing: editing && reorderable,
    rows: favouriteRows,
    toggleEditing: () => {
      haptics.select();
      setEditing((current) => !current);
    },
    retry: () => {
      if (details.type === "error") details.retry();
    },
    sheet: <CircleMuteSheet target={muteTarget} onClose={() => setMuteTarget(null)} />,
  };
};

export type HomeFavouritesState = ReturnType<typeof useHomeFavourites>;
