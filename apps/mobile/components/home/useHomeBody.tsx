import type { CircleMuteTarget } from "@/components/circlesAll/CircleMuteSheet";
import type { SidebarCircleContext } from "@/components/home/HomeSidebarCircleRow";
import type { SidebarPersonContext } from "@/components/home/HomeSidebarPersonRow";
import type { Favourites } from "@/components/home/homeMenuSections";
import type { PersonMuteTarget } from "@/components/peopleAll/PersonMuteSheet";
import type { HomeAppRows, HomeBodyInput } from "./types";
import { useQuery } from "@reintersect/database/zero/react";
import { Text } from "@reintersect/ui-react-native";
import { queries } from "@reintersect/zero";
import { useState } from "react";
import { AvatarWrapper } from "@/components/AvatarWrapper";
import { CircleMuteSheet } from "@/components/circlesAll/CircleMuteSheet";
import { useCirclePins } from "@/components/circlesAll/useCirclePins";
import { useCircleStreams } from "@/components/circlesAll/useCircleStreams";
import { HomePinReorderSheet } from "@/components/home/HomePinReorderSheet";
import { usePinMoves } from "@/components/home/usePinMoves";
import { useSidebarCircles } from "@/components/home/useSidebarCircles";
import { useSidebarPeople } from "@/components/home/useSidebarPeople";
import { PersonMuteSheet } from "@/components/peopleAll/PersonMuteSheet";
import { usePersonPins } from "@/components/peopleAll/usePersonPins";
import { useStatusCustomEmoji } from "@/components/peopleAll/useStatusCustomEmoji";
import { useZeroConnection } from "@/hooks/useZeroConnection";
import { listSettled } from "./querySettled";
import { usePinnedSignals } from "./usePinnedSignals";

type ReorderTarget = "circles" | "people";

export const useHomeBody = (favourites: Favourites) => {
  const { offline } = useZeroConnection();
  const circles = useSidebarCircles();
  const people = useSidebarPeople();
  const circlePins = useCirclePins(usePinnedSignals(circles.signals, ({ teamId }) => teamId));
  const circleStreams = useCircleStreams();
  const customEmojiById = useStatusCustomEmoji();
  const personPins = usePersonPins(usePinnedSignals(people.signals, ({ personId }) => personId));
  const pinMoves = usePinMoves();
  const [connected, connectedDetails] = useQuery(queries.connect.mine());
  const [muteTarget, setMuteTarget] = useState<CircleMuteTarget | null>(null);
  const [personMuteTarget, setPersonMuteTarget] = useState<PersonMuteTarget | null>(null);
  const [reorder, setReorder] = useState<ReorderTarget | null>(null);
  const cold = circles.loading && people.loading;
  const { external } = circles;
  const pinnedPeople = usePinnedSignals(people.pinned, ({ personId }) => personId);

  const input: HomeBodyInput<HomeAppRows> = cold
    ? { state: "cold", offline }
    : {
        state: "ready",
        circles: {
          failed: circles.failed,
          loading: circles.loading,
          hasCircles: circles.hasCircles,
          pinned: circles.pinned,
          active: circles.active,
          peeks: circles.peeks,
        },
        external: {
          shown: !(
            external.top.length === 0 ||
            (connectedDetails.type === "unknown" && connected.length === 0)
          ),
          top: external.top,
          seeAll: external.seeAll,
        },
        people: {
          failed: people.failed,
          loading: people.loading,
          hasPeople: people.signals.length > 0,
          pinned: people.pinned,
          active: people.active,
        },
      };

  const circleContext: SidebarCircleContext = {
    favourites,
    pins: circlePins,
    chatEnabled: circles.chatEnabled,
    streamsOf: circleStreams,
    pinnedCount: circles.pinned.length,
    connectPeerOf: (teamId) => connected.find(({ id }) => id === teamId)?.connectPeer,
    onCustomMute: (teamSlug) => setMuteTarget({ teamSlugs: [teamSlug] }),
    onReorderPins: () => setReorder("circles"),
  };
  const personContext: SidebarPersonContext = {
    favourites,
    pins: personPins,
    pinnedIds: pinnedPeople.map(({ personId }) => personId),
    customEmojiById,
    onMovePin: pinMoves.movePerson,
    onReorderPins: () => setReorder("people"),
    onCustomMute: (personId) => setPersonMuteTarget({ personIds: [personId] }),
  };

  return {
    input,
    settled:
      circles.rankingSettled && people.rankingSettled && listSettled(connected, connectedDetails),
    circles,
    people,
    circleContext,
    personContext,
    preloadCircles: [...circles.pinned, ...circles.active],
    sheets: (
      <>
        <CircleMuteSheet target={muteTarget} onClose={() => setMuteTarget(null)} />
        <PersonMuteSheet target={personMuteTarget} onClose={() => setPersonMuteTarget(null)} />
        <HomePinReorderSheet
          visible={reorder === "circles"}
          rows={circles.pinned.map(({ teamId, team }) => ({
            id: teamId,
            title: team.name,
            leading: <Text className="text-[21px]">{team.emoji}</Text>,
          }))}
          onMove={pinMoves.moveCircle}
          onClose={() => setReorder(null)}
        />
        <HomePinReorderSheet
          visible={reorder === "people"}
          rows={people.pinned.map(({ personId, name, person }) => ({
            id: personId,
            title: name,
            leading: <AvatarWrapper memberId={personId} user={person.user} className="size-7" />,
          }))}
          onMove={pinMoves.movePerson}
          onClose={() => setReorder(null)}
        />
      </>
    ),
  };
};

export type HomeBodyState = ReturnType<typeof useHomeBody>;
