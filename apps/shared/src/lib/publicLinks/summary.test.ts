import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { PUBLIC_LINK_STORY_FIXTURES } from "./publicLinkStoryFixture";
import { publicLinkExcerpt, publicLinkFacts, publicLinkPeople } from "./summary";

const {
  chat,
  decision,
  multiParticipantChat,
  passport,
  passportWithPeople,
  post,
  postWithoutReplies,
} = PUBLIC_LINK_STORY_FIXTURES;

const fact = (text: string) => ({ text, accent: false });

const ownerless = {
  ...decision,
  payload: { ...decision.payload, resources: post.payload.replies.resources },
};

const names = (people: ReadonlyArray<{ readonly name: string }>) =>
  Array.map(people, ({ name }) => name);

describe("publicLinkExcerpt", () => {
  it("reads the post body as plain text", () => {
    expect(publicLinkExcerpt(post)).toEqual(
      Option.some(
        "Since Tuesday the cache stops answering after the TTL sweep runs under load. Attaching the incident report from our side.",
      ),
    );
  });

  it("uses the decision summary and skips a blank one", () => {
    const blank = {
      ...decision,
      payload: { ...decision.payload, decision: { ...decision.payload.decision, summary: "  " } },
    };

    expect(publicLinkExcerpt(decision)).toEqual(Option.some(decision.payload.decision.summary));
    expect(publicLinkExcerpt(blank)).toEqual(Option.none());
  });

  it("uses the first prompt of a chat and nothing when there is none", () => {
    const empty = { ...chat, payload: { ...chat.payload, turns: [] } };

    expect(publicLinkExcerpt(chat)).toEqual(
      Option.some("Where does the eviction stall stand, and what's left before 0.25.1 ships?"),
    );
    expect(publicLinkExcerpt(empty)).toEqual(Option.none());
  });

  it("has no excerpt for a passport, which describes itself instead", () => {
    expect(publicLinkExcerpt(passport)).toEqual(Option.none());
  });
});

describe("publicLinkFacts", () => {
  it("counts included replies before the post date", () => {
    expect(publicLinkFacts(post)).toEqual([fact("2 replies"), fact("Sep 26")]);
    expect(publicLinkFacts(postWithoutReplies)).toEqual([fact("Sep 26")]);
  });

  it("leads a decision with the accented label, then the date and owners", () => {
    expect(publicLinkFacts(decision)).toEqual([
      { text: "Decision", accent: true },
      fact("Decided Sep 27"),
      fact("2 owners"),
    ]);
    expect(publicLinkFacts(ownerless)).toEqual([
      { text: "Decision", accent: true },
      fact("Decided Sep 27"),
    ]);
  });

  it("names the agent and counts the chat's messages", () => {
    expect(publicLinkFacts(chat)).toEqual([fact("Claude Code"), fact("4 messages")]);
  });

  it("labels a passport, then counts its circles, people and things", () => {
    const { circles, people, things } = passport.payload.passport.readout;

    expect(publicLinkFacts(passport)).toEqual([
      { text: "Passport", accent: true },
      fact(`${circles} circles`),
      fact(`${people} people`),
      fact(`${things} things`),
    ]);
  });
});

describe("publicLinkPeople", () => {
  it("puts the post author first, then the other participants once each", () => {
    expect(names(publicLinkPeople(post))).toEqual(["Aaron Boodman", "Mara Quinn"]);
  });

  it("shows decision owners, or the post author when nobody owns it", () => {
    expect(names(publicLinkPeople(decision))).toEqual(["Mara Quinn", "Aaron Boodman"]);
    expect(names(publicLinkPeople(ownerless))).toEqual(["Aaron Boodman"]);
  });

  it("puts the chat owner first, then other prompt authors, then the agent on its seed", () => {
    expect(publicLinkPeople(chat)).toEqual([
      chat.payload.owner,
      { id: "agent_claude_code", name: "Claude Code", avatarUrl: null },
    ]);
    expect(names(publicLinkPeople(multiParticipantChat))).toEqual([
      "Mara Quinn",
      "Dev Patel",
      "Lena Ortiz",
      "Claude Code",
    ]);
  });

  it("shows only the passport's bearer while people are hidden", () => {
    expect(publicLinkPeople(passport)).toEqual([passport.sharer]);
  });

  it("follows the bearer with their people when the passport shows them", () => {
    const shown = passportWithPeople.payload.passport.chapters.people ?? [];

    expect(names(publicLinkPeople(passportWithPeople))).toEqual([
      passportWithPeople.sharer.name,
      ...Array.map(shown, ({ name }) => name),
    ]);
    expect(Array.every(publicLinkPeople(passportWithPeople), ({ name }) => name !== "")).toBe(true);
  });
});
