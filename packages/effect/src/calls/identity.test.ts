import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  agentIdentity,
  externalIdentity,
  guestIdentity,
  memberIdentity,
  parseCallIdentity,
  parseVoiceIdentity,
  voiceIdentity,
} from "#calls/identity";

describe("call identities", () => {
  it("round-trips every participant kind", () => {
    expect(parseCallIdentity(memberIdentity("mem_1"))).toStrictEqual(
      Option.some({ kind: "member", id: "mem_1" }),
    );
    expect(parseCallIdentity(guestIdentity("par_1"))).toStrictEqual(
      Option.some({ kind: "guest", id: "par_1" }),
    );
    expect(parseCallIdentity(agentIdentity("agent_1"))).toStrictEqual(
      Option.some({ kind: "agent", id: "agent_1" }),
    );
    expect(parseCallIdentity(externalIdentity("act_1"))).toStrictEqual(
      Option.some({ kind: "external", id: "act_1" }),
    );
    expect(
      parseCallIdentity(voiceIdentity({ deviceParticipantId: "par_room", voiceIndex: 2 })),
    ).toStrictEqual(Option.some({ kind: "voice", id: "par_room:2" }));
  });

  it("reads the device and index out of a voice identity", () => {
    expect(parseVoiceIdentity("voice:par_room:11")).toStrictEqual(
      Option.some({ deviceParticipantId: "par_room", voiceIndex: 11 }),
    );
    expect(parseVoiceIdentity(memberIdentity("mem_1"))).toStrictEqual(Option.none());
  });

  it("rejects unknown kinds and malformed identities", () => {
    expect(parseCallIdentity("admin:mem_1")).toStrictEqual(Option.none());
    expect(parseCallIdentity("member:")).toStrictEqual(Option.none());
    expect(parseCallIdentity("external:")).toStrictEqual(Option.none());
    expect(parseCallIdentity("user-1")).toStrictEqual(Option.none());
    expect(parseCallIdentity("member:a b")).toStrictEqual(Option.none());
    expect(parseCallIdentity("voice:par_room")).toStrictEqual(Option.none());
    expect(parseCallIdentity("voice:par_room:two")).toStrictEqual(Option.none());
    expect(parseCallIdentity("voice:par:room:1")).toStrictEqual(Option.none());
  });
});
