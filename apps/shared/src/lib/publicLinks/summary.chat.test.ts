import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import { PUBLIC_CHAT_STORY_FIXTURES } from "./publicChatStoryFixture";
import { publicLinkExcerpt, publicLinkFacts, publicLinkPeople, publicLinkTitle } from "./summary";

const {
  message,
  messageWithoutText,
  conversation,
  conversationDiscussing,
  conversationLineHidden,
  emptyConversation,
  outcome,
  outcomeDecided,
  outcomeWaiting,
} = PUBLIC_CHAT_STORY_FIXTURES;

const { card } = conversation.payload;

const fact = (text: string) => ({ text, accent: false });

const names = (people: ReadonlyArray<{ readonly name: string }>) =>
  Array.map(people, ({ name }) => name);

const withoutStanding = {
  ...conversation,
  payload: { ...conversation.payload, card: { ...card, whereStands: null } },
};

const standingOnly = {
  ...outcome,
  payload: { ...outcome.payload, card: { ...card, agreed: null } },
};

describe("publicLinkTitle for chat links", () => {
  it("names a message's author, leaving its words to the description", () => {
    expect(publicLinkTitle(message)).toBe(
      m.public_links_viewer_message_title({ name: message.payload.message.author.name }),
    );
    expect(publicLinkTitle(messageWithoutText)).toBe(
      m.public_links_viewer_message_title({ name: "Theo Park" }),
    );
    expect(publicLinkTitle(conversation)).toBe(card.title);
    expect(
      publicLinkTitle({ ...conversation, link: { ...conversation.link, title: "Stored title" } }),
    ).toBe(card.title);
  });
});

describe("publicLinkExcerpt for chat links", () => {
  it("reads a message's text and has nothing for a message without any", () => {
    expect(publicLinkExcerpt(message)).toEqual(
      Option.some("Shipping Thursday works. I'll have the pricing copy in by Wednesday."),
    );
    expect(publicLinkExcerpt(messageWithoutText)).toEqual(Option.none());
  });

  it("describes a whole conversation by where it stands and never by a message", () => {
    expect(publicLinkExcerpt(conversation)).toEqual(Option.some(card.whereStands));
    expect(publicLinkExcerpt(withoutStanding)).toEqual(Option.none());
    expect(publicLinkExcerpt(emptyConversation)).toEqual(Option.none());
  });

  it("leaves out a line that isn't worth showing", () => {
    expect(publicLinkExcerpt(conversationLineHidden)).toEqual(Option.none());
  });

  it("describes an outcome by what was agreed, then by where it stands, never by a message", () => {
    expect(publicLinkExcerpt(outcome)).toEqual(Option.some(card.agreed?.statement));
    expect(publicLinkExcerpt(standingOnly)).toEqual(Option.some(card.whereStands));
    expect(publicLinkExcerpt(outcomeWaiting)).toEqual(Option.none());
  });
});

describe("publicLinkFacts for chat links", () => {
  it("names a message's author and the day it was said", () => {
    expect(publicLinkFacts(message)).toEqual([
      fact(message.payload.message.author.name),
      fact("Oct 9"),
    ]);
  });

  it("gives a whole conversation its status, message count and last day", () => {
    expect(publicLinkFacts(conversation)).toEqual([
      fact("Agreed"),
      fact("7 messages"),
      fact("Oct 9"),
    ]);
    expect(publicLinkFacts(emptyConversation)).toEqual([
      fact("Waiting on Theo Park and 1 other"),
      fact("Oct 9"),
    ]);
  });

  it("leaves the status off a Discussing conversation that has not earned it", () => {
    expect(publicLinkFacts(conversationDiscussing)).toEqual([fact("2 messages"), fact("Oct 9")]);
  });

  it("leads an outcome with its status in the accent and never counts messages", () => {
    expect(publicLinkFacts(outcome)).toEqual([{ text: "Agreed", accent: true }, fact("Oct 9")]);
    expect(publicLinkFacts(outcomeDecided)).toEqual([
      { text: "Decided", accent: true },
      fact("Oct 9"),
    ]);
  });
});

describe("publicLinkPeople for chat links", () => {
  it("shows a message's author", () => {
    expect(names(publicLinkPeople(message))).toEqual([message.payload.message.author.name]);
  });

  it("shows who agreed and who took part, once each, or who started it when nobody did", () => {
    const nobody = {
      ...outcome,
      payload: { ...outcome.payload, card: { ...card, agreed: null, people: [] } },
    };

    expect(names(publicLinkPeople(conversation))).toEqual(names(card.people));
    expect(names(publicLinkPeople(outcomeWaiting))).toEqual(
      names(outcomeWaiting.payload.card.people),
    );
    expect(names(publicLinkPeople(nobody))).toEqual([card.startedBy.name]);
  });
});
