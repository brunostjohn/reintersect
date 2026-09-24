import type { ConnectorComment } from "#schema/connectorEvents";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import {
  isBotComment,
  isReintersectBotComment,
  reintersectBotIdentities,
} from "#schema/reintersectBots";

const comment = (fields: Partial<ConnectorComment>): ConnectorComment => ({
  author: {},
  body: "",
  createdAt: "2026-09-22T09:54:27.000Z",
  ...fields,
});

const DEFAULT_IDENTITIES = reintersectBotIdentities(Option.none());

describe("isBotComment", () => {
  it("only treats a provider-marked bot comment as one", () => {
    expect(isBotComment(comment({ bot: true }))).toBe(true);
    expect(isBotComment(comment({ botName: "reintersect" }))).toBe(false);
    expect(isBotComment(comment({}))).toBe(false);
  });
});

describe("isReintersectBotComment", () => {
  it("recognises every deployed GitHub App identity", () => {
    const logins = ["reintersect[bot]", "reintersect-dev[bot]", "reintersect-staging[bot]"];

    expect(
      logins.every((login) =>
        isReintersectBotComment({
          comment: comment({ bot: true, botName: login }),
          identities: DEFAULT_IDENTITIES,
          provider: "github",
        }),
      ),
    ).toBe(true);
  });

  it("recognises the app slug a comment was performed through", () => {
    expect(
      isReintersectBotComment({
        comment: comment({ bot: true, botName: "reintersect-staging" }),
        identities: DEFAULT_IDENTITIES,
        provider: "github",
      }),
    ).toBe(true);
  });

  it("recognises a Linear application actor by name whatever its casing", () => {
    expect(
      isReintersectBotComment({
        comment: comment({ bot: true, botName: "  Reintersect Dev " }),
        identities: DEFAULT_IDENTITIES,
        provider: "linear",
      }),
    ).toBe(true);
  });

  it("leaves other bots and people alone", () => {
    expect(
      isReintersectBotComment({
        comment: comment({ bot: true, botName: "graphite-app[bot]" }),
        identities: DEFAULT_IDENTITIES,
        provider: "github",
      }),
    ).toBe(false);
    expect(
      isReintersectBotComment({
        comment: comment({ author: { login: "brunostjohn" } }),
        identities: DEFAULT_IDENTITIES,
        provider: "github",
      }),
    ).toBe(false);
  });

  it("never withholds a Granola transcript turn", () => {
    expect(
      isReintersectBotComment({
        comment: comment({ bot: true, botName: "reintersect" }),
        identities: DEFAULT_IDENTITIES,
        provider: "granola",
      }),
    ).toBe(false);
  });

  it("accepts a renamed application through the environment override", () => {
    const identities = reintersectBotIdentities(
      Option.some(" Reintersect Preview ,reintersect-qa"),
    );

    expect(
      isReintersectBotComment({
        comment: comment({ bot: true, botName: "reintersect preview" }),
        identities,
        provider: "linear",
      }),
    ).toBe(true);
    expect(
      isReintersectBotComment({
        comment: comment({ bot: true, botName: "reintersect-qa" }),
        identities,
        provider: "github",
      }),
    ).toBe(true);
  });
});
