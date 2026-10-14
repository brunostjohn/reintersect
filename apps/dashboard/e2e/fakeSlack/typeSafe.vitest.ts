import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import {
  AGREED_JEV_QUESTIONS,
  AGREED_JEV_THRESHOLDS,
  acceptsAgreement,
  agreedJevState,
} from "@reintersect/background-jobs/modelContracts";
import { actOver, agreementOn } from "@reintersect/chat-structuring/status";
import { TypeSafe } from "@reintersect/effect/services";
import { ConfigProvider, Effect, Option } from "effect";
import { afterAll, describe, expect, it } from "vitest";
import { chatMessage, minutesAfter, PEOPLE } from "./modelTestKit";
import { startFakeSlack } from "./server";

const JEV_MODEL = "jev-1.13.0";

const PROPOSAL = chatMessage({ id: "m-1", text: "Let's ship the beta on Friday" });

const ACCEPTANCE = chatMessage({
  id: "m-2",
  authorId: "kai",
  text: "Agreed, let's do it",
  createdAt: minutesAfter(1),
});

const OBJECTION = chatMessage({
  id: "m-3",
  authorId: "bo",
  text: "not sure about that date",
  createdAt: minutesAfter(2),
});

const fakeSlack = startFakeSlack(0);

afterAll(async () => {
  await (await fakeSlack).close();
});

const baseUrl = async () => `http://127.0.0.1:${(await fakeSlack).port}/__typesafe`;

const askAboutAgreement = async (messages: ReadonlyArray<ChatMessage>) => {
  const candidate = Option.getOrThrow(agreementOn(actOver(messages), 0));
  const config = ConfigProvider.fromMap(
    new Map([
      ["TYPESAFE_API_KEY", "e2e-typesafe-key"],
      ["TYPESAFE_BASE_URL", await baseUrl()],
    ]),
  );
  const { answers, model } = await Effect.flatMap(TypeSafe, (typeSafe) =>
    typeSafe.systemOne({
      model: JEV_MODEL,
      state: agreedJevState({ candidate, messages, people: PEOPLE }),
      questions: AGREED_JEV_QUESTIONS,
    }),
  ).pipe(Effect.provide(TypeSafe.Default), Effect.withConfigProvider(config), Effect.runPromise);

  return {
    model,
    answers: {
      agreed: answers.agreed.noul,
      proposal: answers.proposal.noul,
      pushback: answers.pushback.noul,
    },
  };
};

const post = async (payload: unknown) =>
  fetch(`${await baseUrl()}/v1/systemone`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });

const noulQuestions = (...names: ReadonlyArray<string>) =>
  Object.fromEntries(names.map((name) => [name, { type: "noul", instructions: name }]));

describe("fake Jev", () => {
  it("passes the Agreed second key when someone else backs the proposal", async () => {
    const { model, answers } = await askAboutAgreement([PROPOSAL, ACCEPTANCE]);

    expect(model).toBe(JEV_MODEL);
    expect(answers).toEqual({ agreed: 0.95, proposal: 0.95, pushback: 0.05 });
    expect(acceptsAgreement(answers, AGREED_JEV_THRESHOLDS)).toBe(true);
  });

  it("holds the Agreed second key while a later message objects", async () => {
    const { answers } = await askAboutAgreement([PROPOSAL, ACCEPTANCE, OBJECTION]);

    expect(answers.pushback).toBe(0.95);
    expect(acceptsAgreement(answers, AGREED_JEV_THRESHOLDS)).toBe(false);
  });

  it("answers the promise questions from the line itself", async () => {
    const response = await post({
      model: JEV_MODEL,
      state: { line: { author: "Kai Tran", text: "I'll send the deck by Friday" }, before: [] },
      questions: noulQuestions("commits", "conditional", "playful", "aside"),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      model: JEV_MODEL,
      answers: {
        commits: { type: "noul", noul: 0.95 },
        conditional: { type: "noul", noul: 0.05 },
        playful: { type: "noul", noul: 0.05 },
        aside: { type: "noul", noul: 0.05 },
      },
    });
  });

  it("never promotes an imported reply chain", async () => {
    const response = await post({
      model: JEV_MODEL,
      state: { messages: [] },
      questions: {
        ...noulQuestions("conversation", "smallTalk"),
        substance: {
          type: "score",
          instructions: "How much substance?",
          criteria: ["none", "some"],
        },
      },
    });

    expect(await response.json()).toMatchObject({
      answers: {
        conversation: { noul: 0.05 },
        smallTalk: { noul: 0.95 },
        substance: { type: "score", score: 0 },
      },
    });
  });

  it("refuses a question set it has no rule for", async () => {
    const response = await post({
      model: JEV_MODEL,
      state: "anything",
      questions: noulQuestions("urgent"),
    });

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: { message: "The e2e Jev has no answers for the questions [urgent]" },
    });
  });
});
