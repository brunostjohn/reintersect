import type { RoomIdentity } from "./types";
import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import { absentMembers, seatedMemberIds } from "./absent";

const member = (memberId: string, microphone = true): RoomIdentity => ({
  identity: `member:${memberId}`,
  kind: "member",
  microphone,
});

const CIRCLE = [
  { memberId: "mem_bruno", firstName: "Bruno" },
  { memberId: "mem_fabia", firstName: "Fabia" },
  { memberId: "mem_nadia", firstName: "Nadia" },
  { memberId: "mem_grace", firstName: "Grace" },
];

describe("absentMembers", () => {
  it("keeps the circle members who are not in the room and marks the ones who stepped out", () => {
    const absent = absentMembers({
      circle: CIRCLE,
      present: [
        member("mem_bruno"),
        member("mem_fabia"),
        { identity: "guest:participant_alex", kind: "guest", microphone: true },
      ],
      away: [{ identity: "member:mem_fabia", untilMs: 1_790_000_000_000 }],
    });

    expect(absent).toStrictEqual([
      { memberId: "mem_fabia", firstName: "Fabia", away: true },
      { memberId: "mem_nadia", firstName: "Nadia", away: false },
      { memberId: "mem_grace", firstName: "Grace", away: false },
    ]);
  });

  it("ignores guests and malformed identities when deciding who is seated", () => {
    expect(
      seatedMemberIds({
        present: [
          member("mem_bruno"),
          member("mem_bruno"),
          { identity: "guest:mem_nadia", kind: "guest", microphone: true },
          { identity: "not an identity", kind: "member", microphone: false },
        ],
        away: [],
      }),
    ).toStrictEqual(["mem_bruno"]);
  });

  it("bounds the absent list to fifty members and never lists anyone twice", () => {
    const circle = Array.makeBy(80, (index) => ({
      memberId: `mem_${index}`,
      firstName: `M${index}`,
    }));
    const absent = absentMembers({
      circle: [...circle, circle[0] ?? { memberId: "mem_0", firstName: "M0" }],
      present: [],
      away: [],
    });

    expect(absent).toHaveLength(50);
    expect(Array.dedupe(absent.map(({ memberId }) => memberId))).toHaveLength(50);
  });
});
