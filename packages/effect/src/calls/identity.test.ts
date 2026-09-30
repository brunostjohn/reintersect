import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { agentIdentity, guestIdentity, memberIdentity, parseCallIdentity } from "#calls/identity";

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
  });

  it("rejects unknown kinds and malformed identities", () => {
    expect(parseCallIdentity("admin:mem_1")).toStrictEqual(Option.none());
    expect(parseCallIdentity("member:")).toStrictEqual(Option.none());
    expect(parseCallIdentity("user-1")).toStrictEqual(Option.none());
    expect(parseCallIdentity("member:a b")).toStrictEqual(Option.none());
  });
});
