import { describe, expect, it } from "@effect/vitest";
import {
  makePseudonymiser,
  nameVariants,
  personKey,
  placeholderTable,
  scrubSecrets,
  workspaceKey,
} from "./pseudonymise.ts";

const SECRET = "test-export-secret";

const people = {
  organizationId: "org-1",
  ownerIds: ["member-maya", "member-sam", "person-dana"],
  ownerOf: new Map([
    ["actor-maya", "member-maya"],
    ["person-dana", "person-dana"],
    ["person-dana-old", "person-dana"],
  ]),
  names: [
    ...nameVariants(["Maya Lindqvist"]).map((variant) => ({ ownerId: "member-maya", variant })),
    ...nameVariants(["Sam Ortiz"]).map((variant) => ({ ownerId: "member-sam", variant })),
    ...nameVariants(["Dana Okafor"]).map((variant) => ({ ownerId: "person-dana", variant })),
    ...nameVariants(["Danielle Okafor"]).map((variant) => ({ ownerId: "person-dana", variant })),
  ],
};

const pseudonymiser = makePseudonymiser({ secret: SECRET, people, windows: ["team-1:2026-10-08"] });

describe("structuring export pseudonymisation", () => {
  it("keys people per workspace with an HMAC that never contains the raw id", () => {
    const key = personKey({ secret: SECRET, organizationId: "org-1", id: "member-maya" });

    expect(key).toMatch(/^[0-9a-f]{32}$/u);
    expect(key).not.toContain("maya");
    expect(personKey({ secret: SECRET, organizationId: "org-2", id: "member-maya" })).not.toBe(key);
    expect(personKey({ secret: "rotated", organizationId: "org-1", id: "member-maya" })).not.toBe(
      key,
    );
    expect(workspaceKey(SECRET, "org-1")).toMatch(/^[0-9a-f]{32}$/u);
  });

  it("gives a member's actor the same key as the member", () => {
    expect(pseudonymiser.person("actor-maya")).toBe(pseudonymiser.person("member-maya"));
  });

  it("numbers placeholders per window so the same person can differ across windows", () => {
    const ownerIds = Array.from({ length: 12 }, (_, index) => `member-${index}`);
    const first = placeholderTable({ secret: SECRET, window: "team-1:2026-10-08", ownerIds });
    const again = placeholderTable({ secret: SECRET, window: "team-1:2026-10-08", ownerIds });
    const other = placeholderTable({ secret: SECRET, window: "team-1:2026-10-09", ownerIds });

    expect([...first.entries()]).toEqual([...again.entries()]);
    expect(new Set(first.values()).size).toBe(12);
    expect([...first.entries()]).not.toEqual([...other.entries()]);
  });

  it("replaces full names, first names, emails and member ids in text", () => {
    const text = pseudonymiser.text(
      "team-1:2026-10-08",
      "maya Lindqvist asked Sam (sam.ortiz@example.com) about member-sam; Mayan ruins stay",
    );
    const placeholders = placeholderTable({
      secret: SECRET,
      window: "team-1:2026-10-08",
      ownerIds: people.ownerIds,
    });

    expect(text).toBe(
      `${placeholders.get("member-maya")} asked ${placeholders.get("member-sam")} ([email]) about ${pseudonymiser.person("member-sam")}; Mayan ruins stay`,
    );
  });

  it("replaces outside people's names, including a merged name, in memo lines and waits", () => {
    const placeholders = placeholderTable({
      secret: SECRET,
      window: "team-1:2026-10-08",
      ownerIds: people.ownerIds,
    });
    const dana = placeholders.get("person-dana");

    expect(
      pseudonymiser.text(
        "team-1:2026-10-08",
        "[0:41] Dana Okafor (external): the budget is 40k. Danielle will send it",
      ),
    ).toBe(`[0:41] ${dana} (external): the budget is 40k. ${dana} will send it`);
    expect(pseudonymiser.json("team-1:2026-10-08", { personId: "person-dana-old" })).toEqual({
      personId: pseudonymiser.person("person-dana"),
    });
    expect(new Set(placeholders.values()).size).toBe(people.ownerIds.length);
  });

  it("drops URL queries and fragments, and emails, from text and reference keys", () => {
    expect(scrubSecrets("url:mailto:sam.ortiz@example.com")).toBe("url:mailto:[email]");
    expect(scrubSecrets("url:https://docs.example.com/invite?token=s3cr3t&utm=1")).toBe(
      "url:https://docs.example.com/invite",
    );
    expect(
      pseudonymiser.text(
        "team-1:2026-10-08",
        "join via https://app.example.com/auth#access_token=abc [ref:url:https://x.io/a?k=v]",
      ),
    ).toBe("join via https://app.example.com/auth [ref:url:https://x.io/a]");
    expect(scrubSecrets("github:pr:12")).toBe("github:pr:12");
  });

  it("pseudonymises ids and names anywhere inside JSON", () => {
    const scrubbed = pseudonymiser.json("team-1:2026-10-08", {
      askedBy: "member-sam",
      prompt: ['{"author":"Maya Lindqvist","id":"actor-maya"}'],
      count: 2,
    });

    expect(scrubbed).toEqual({
      askedBy: pseudonymiser.person("member-sam"),
      prompt: [
        `{"author":"${pseudonymiser.text("team-1:2026-10-08", "Maya Lindqvist")}","id":"${pseudonymiser.person("member-maya")}"}`,
      ],
      count: 2,
    });
    expect(JSON.stringify(scrubbed)).not.toMatch(/maya|sam/iu);
  });

  it("pseudonymises member ids used as JSON keys, such as a prompt's people map", () => {
    const scrubbed = pseudonymiser.json("team-1:2026-10-08", {
      people: { "member-sam": "Sam Ortiz" },
      timeZones: { "member-maya": "Europe/Stockholm" },
    });

    expect(scrubbed).toEqual({
      people: {
        [pseudonymiser.person("member-sam")]: pseudonymiser.text("team-1:2026-10-08", "Sam Ortiz"),
      },
      timeZones: { [pseudonymiser.person("member-maya")]: "Europe/Stockholm" },
    });
    expect(JSON.stringify(scrubbed)).not.toMatch(/maya|sam/iu);
  });
});
