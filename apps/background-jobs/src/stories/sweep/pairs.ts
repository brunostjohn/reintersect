import type { DmPairMembers } from "#stories/units/types";
import { decodeStoryGate, ParsedStoryGate } from "@reintersect/effect/schema";
import { Option } from "effect";

export const dmPairOfRoom = (roomKey: string) =>
  Option.flatMap(decodeStoryGate(roomKey), (gate) =>
    ParsedStoryGate.$match(gate, {
      Pair: ({ memberAId, memberBId }) => Option.some<DmPairMembers>({ memberAId, memberBId }),
      Member: ({ memberId }) =>
        Option.some<DmPairMembers>({ memberAId: memberId, memberBId: memberId }),
      Circle: () => Option.none<DmPairMembers>(),
      AgentChat: () => Option.none<DmPairMembers>(),
    }),
  );
