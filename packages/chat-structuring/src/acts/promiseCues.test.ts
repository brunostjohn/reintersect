import { describe, expect, it } from "vitest";
import { PROMISE_CHANGE, PROMISE_NOT_RELEASE, PROMISE_RELEASE } from "./lexicon.ts";
import { readsAsCommitment } from "./rules.ts";
import { normalizedText } from "./text.ts";

const changes = (text: string) => PROMISE_CHANGE.test(normalizedText(text));

const releases = (text: string) => PROMISE_RELEASE.test(normalizedText(text));

const stopsShort = (text: string) => PROMISE_NOT_RELEASE.test(normalizedText(text));

describe("PROMISE_CHANGE", () => {
  it.each([
    "actually I can’t do Friday",
    "sorry, scratch that, I'm double booked and can't take it after all",
    "bad news, my licence check hasn't come back, so I can't drive it after all",
    "forget it",
    "Monday instead",
    "no can do, Thursday is the earliest",
    "not today, Monday's the best I can do",
    "this is slipping",
    "need to push it back a week",
    "make it Tuesday",
    "nvm",
  ])("reads %j as a line that could change a promise", (text) => {
    expect(changes(text)).toBe(true);
  });

  it.each([
    "thanks!",
    "see you Monday",
    "the meeting's at 3pm",
    "good morning",
    "great",
    "sending it now",
  ])("does not read %j as one", (text) => {
    expect(changes(text)).toBe(false);
  });
});

describe("PROMISE_RELEASE", () => {
  it.each([
    "no need any more, found it in the archive",
    "no need now, found one in the cupboard",
    "don't bother, I sorted it",
    "never mind, it turned up",
    "I don't need it any more",
    "we don’t need that anymore",
    "turns out she doesn't need it",
    "not needed any more",
    "it's no longer needed",
    "don't bother with the FAQ update, we're retiring that page",
  ])("reads %j as letting someone off a promise", (text) => {
    expect(releases(text)).toBe(true);
  });

  it.each(["thanks!", "could you do it today instead?", "any chance of Thursday?"])(
    "does not read %j as one",
    (text) => {
      expect(releases(text)).toBe(false);
    },
  );
});

describe("PROMISE_NOT_RELEASE", () => {
  it.each([
    "no need to rush",
    "no need to reply tonight",
    "you don't need to rush",
    "no rush on this",
    "I don't need it today",
    "we don't need it until Friday",
    "don't need that right now",
  ])("reads %j as being about timing, not about letting them off", (text) => {
    expect(stopsShort(text)).toBe(true);
  });

  it.each([
    "no need any more, found it in the archive",
    "no need now, found one in the cupboard",
    "don't bother with it, I sorted it",
    "don't bother, it's done",
    "don't bother with the cover page",
    "don't bother with the FAQ update, we're retiring that page",
    "no need to send it now",
    "I don't need it any more",
    "we don't need that anymore",
  ])("does not read %j that way", (text) => {
    expect(stopsShort(text)).toBe(false);
  });
});

describe("readsAsCommitment", () => {
  it.each([
    "im also going to send u the materials u need for the friday call tmrw! hope they help!",
    "I'm just gonna grab the keys after lunch",
    "imma ping legal about it later",
    "ill send it over tonight",
    "I will definitely check the numbers before standup",
    "will look tonight",
    "gonna draft the brief this afternoon",
    "yep gonna upload it after this call",
    "sounds good. I'll book the room",
  ])("reads %j as a commitment cue", (text) => {
    expect(readsAsCommitment(text)).toBe(true);
  });

  it.each([
    "im going to be late?",
    "ill be honest, I hated it",
    "you're going to love it",
    "I'm gonna need a nap",
    "will you send it tonight?",
    "can you check the numbers?",
    "she'll send it tomorrow",
    "thanks, that helps",
  ])("does not read %j as one", (text) => {
    expect(readsAsCommitment(text)).toBe(false);
  });
});
