import type { AppStreamEvent } from "./types.ts";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { detectToolkitSlug } from "./toolkitDetection.ts";
import { AppStreamEventBody } from "./types.ts";

const event = (overrides: Partial<AppStreamEvent>) =>
  ({
    source: "reintersect",
    title: Option.none(),
    body: AppStreamEventBody.Markdown({ markdown: "Deploy finished" }),
    threadKey: Option.none(),
    persona: { displayName: Option.none(), avatarUrl: Option.none() },
    idempotencyKey: Option.none(),
    ...overrides,
  }) satisfies AppStreamEvent;

const markdown = (text: string) => AppStreamEventBody.Markdown({ markdown: text });

const sentryDocument = AppStreamEventBody.Document({
  document: {
    type: "doc",
    content: [
      {
        type: "paragraph",
        content: [
          { type: "text", text: "New issue " },
          {
            type: "text",
            text: "TypeError",
            marks: [
              { type: "bold" },
              { type: "link", attrs: { href: "https://acme.sentry.io/issues/1" } },
            ],
          },
        ],
      },
    ],
  },
});

describe("detectToolkitSlug", () => {
  it.each([
    {
      name: "a GitHub source",
      input: event({ source: "github" }),
      expected: Option.some("github"),
    },
    {
      name: "the most linked toolkit in Markdown",
      input: event({
        body: markdown(
          "See https://linear.app/acme/issue/ENG-1, https://github.com/acme/app/pull/1 and https://www.github.com/acme/app/pull/2.",
        ),
      }),
      expected: Option.some("github"),
    },
    {
      name: "the first toolkit on a tie",
      input: event({ body: markdown("https://vercel.com/acme https://linear.app/acme") }),
      expected: Option.some("vercel"),
    },
    {
      name: "a Document link mark",
      input: event({ body: sentryDocument }),
      expected: Option.some("sentry"),
    },
    {
      name: "the persona avatar host",
      input: event({
        persona: {
          displayName: Option.some("Alerts"),
          avatarUrl: Option.some("https://hooks.slack.com/avatar.png"),
        },
      }),
      expected: Option.some("slack"),
    },
    {
      name: "a GitHub avatar host",
      input: event({
        persona: {
          displayName: Option.some("octocat"),
          avatarUrl: Option.some("https://avatars.githubusercontent.com/u/583231?v=4"),
        },
      }),
      expected: Option.some("github"),
    },
    {
      name: "a Slack edge avatar host",
      input: event({
        persona: {
          displayName: Option.some("Alerts"),
          avatarUrl: Option.some("https://a.slack-edge.com/80588/img/plugins/app/bot_48.png"),
        },
      }),
      expected: Option.some("slack"),
    },
    { name: "no links", input: event({}), expected: Option.none() },
    {
      name: "malformed and unknown URLs",
      input: event({
        body: markdown("Broken https://%zz and https:// and https://example.com/github.com"),
      }),
      expected: Option.none(),
    },
    {
      name: "a lookalike domain",
      input: event({ body: markdown("https://notgithub.com/acme") }),
      expected: Option.none(),
    },
  ])("detects $name", ({ input, expected }) => {
    expect(detectToolkitSlug(input)).toStrictEqual(expected);
  });
});
