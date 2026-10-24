import { afterAll, describe, expect, it } from "vitest";
import { startFakeSlack } from "./server";

const JEV_MODEL = "jev-1.13.0";

const fakeSlack = startFakeSlack(0);

afterAll(async () => {
  await (await fakeSlack).close();
});

const baseUrl = async () => `http://127.0.0.1:${(await fakeSlack).port}/__typesafe`;

const post = async (payload: unknown) =>
  fetch(`${await baseUrl()}/v1/systemone`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });

const noulQuestions = (...names: ReadonlyArray<string>) =>
  Object.fromEntries(names.map((name) => [name, { type: "noul", instructions: name }]));

describe("fake Jev", () => {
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
