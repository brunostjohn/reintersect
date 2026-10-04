import type { BotFeedOptions } from "./botFeeds.ts";
import { describe, expect, it } from "@effect/vitest";
import { FastCheck, Option } from "effect";
import {
  botFeedSource,
  isBotFeed,
  isStrongBotFeed,
  looksLikeFeed,
  provenBotFeed,
} from "./botFeeds.ts";
import { BOT_FEED_MIN_SAMPLED_MESSAGES } from "./constants.ts";

const feed = (fields: Partial<BotFeedOptions> & Pick<BotFeedOptions, "name">): BotFeedOptions => ({
  topic: "",
  purpose: "",
  sampledMessageCount: null,
  botMessageCount: null,
  humanAuthorCount: null,
  botMemberCount: 0,
  humanMemberCount: 4,
  membersKnown: true,
  ...fields,
});

describe("isStrongBotFeed", () => {
  it.each([
    "alerts",
    "alert-payments",
    "notif-builds",
    "notifications",
    "feed-github",
    "feeds-sales",
    "bot-standup",
    "bots",
    "sys-status",
    "logs-api",
    "payments-alerts",
    "payments-alert",
    "payments-notifications",
    "payments-notifs",
    "github-feed",
    "api-logs",
    "standup-bot",
    "standup-bots",
    "web-ci",
    "prod-deploys",
    "ios-builds",
    "db-monitoring",
  ])("recognises %s", (name) => {
    expect(isStrongBotFeed(name)).toBe(true);
  });

  it.each(["payments", "feedback", "botany", "deploys", "ci", "team-bots-discussion", "alerting"])(
    "does not flag %s",
    (name) => {
      expect(isStrongBotFeed(name)).toBe(false);
    },
  );
});

describe("botFeedSource with authorship evidence", () => {
  it("flags a webhook feed that has no app member", () => {
    const options = feed({
      name: "deploys",
      humanMemberCount: 6,
      sampledMessageCount: 40,
      botMessageCount: 38,
      humanAuthorCount: 1,
    });

    expect(botFeedSource(options)).toEqual(Option.some("evidence"));
    expect(provenBotFeed(options)).toBe(true);
  });

  it("flags a plainly named channel hundreds of people are in once ten messages are sampled", () => {
    const options = feed({
      name: "payments",
      humanMemberCount: 300,
      sampledMessageCount: 10,
      botMessageCount: 9,
      humanAuthorCount: 1,
    });

    expect(botFeedSource(options)).toEqual(Option.some("evidence"));
    expect(provenBotFeed(options)).toBe(true);
  });

  it.each([
    [
      "incidents where three people discuss the alerts",
      feed({
        name: "incidents",
        purpose: "Alerts from PagerDuty",
        botMemberCount: 1,
        humanMemberCount: 1,
        sampledMessageCount: 30,
        botMessageCount: 20,
        humanAuthorCount: 3,
      }),
    ],
    [
      "alerts where two people post",
      feed({ name: "alerts", sampledMessageCount: 10, botMessageCount: 8, humanAuthorCount: 2 }),
    ],
    [
      "a strong feed name with one member where two people post",
      feed({
        name: "alerts",
        humanMemberCount: 1,
        sampledMessageCount: 10,
        botMessageCount: 8,
        humanAuthorCount: 2,
      }),
    ],
    [
      "a strong feed name that one person writes in",
      feed({
        name: "prod-deploys",
        sampledMessageCount: 10,
        botMessageCount: 2,
        humanAuthorCount: 1,
      }),
    ],
  ])("keeps %s", (_, options) => {
    expect(botFeedSource(options)).toEqual(Option.none());
    expect(provenBotFeed(options)).toBe(false);
  });

  it.each([
    ["places a feed name four people are in", 4, Option.none()],
    ["trusts a feed name one person is in", 1, Option.some("name")],
  ])("has no verdict below the sampled message minimum and %s", (_, humanMemberCount, source) => {
    const options = feed({
      name: "payments-alerts",
      humanMemberCount,
      sampledMessageCount: 3,
      botMessageCount: 3,
      humanAuthorCount: 0,
    });

    expect(botFeedSource(options)).toEqual(source);
    expect(provenBotFeed(options)).toBe(false);
  });

  it("treats partial authorship counts as no evidence", () => {
    expect(
      provenBotFeed({ sampledMessageCount: 40, botMessageCount: 40, humanAuthorCount: null }),
    ).toBe(false);
  });
});

describe("botFeedSource without evidence", () => {
  it.each([
    [
      "a strong feed name with one person",
      feed({ name: "payments-alerts", humanMemberCount: 1 }),
      "name",
    ],
    [
      "a strong deploys feed with one person",
      feed({ name: "prod-deploys", humanMemberCount: 1 }),
      "name",
    ],
    [
      "github with its app and one person",
      feed({ name: "github", botMemberCount: 1, humanMemberCount: 1 }),
      "membership",
    ],
    [
      "an integration with its app and one person",
      feed({ name: "github-payments", botMemberCount: 1, humanMemberCount: 1 }),
      "membership",
    ],
    [
      "a vendor name split across tokens with its app and one person",
      feed({ name: "status-page", botMemberCount: 1, humanMemberCount: 1 }),
      "membership",
    ],
    [
      "a feed word with an app and one person",
      feed({ name: "deploys", botMemberCount: 1, humanMemberCount: 1 }),
      "membership",
    ],
    [
      "a feed prefix with an app and one person",
      feed({ name: "ci-payments", botMemberCount: 1, humanMemberCount: 1 }),
      "membership",
    ],
    [
      "a channel where apps outnumber people",
      feed({ name: "payments", botMemberCount: 2, humanMemberCount: 1 }),
      "membership",
    ],
    [
      "a channel with three apps and two people",
      feed({ name: "payments", botMemberCount: 3, humanMemberCount: 2 }),
      "membership",
    ],
    [
      "sentry with one person and a purpose naming the app",
      feed({ name: "sentry", purpose: "Alerts from Sentry", humanMemberCount: 1 }),
      "name",
    ],
    [
      "an integration name with one person",
      feed({ name: "jira-payments", humanMemberCount: 1 }),
      "name",
    ],
    [
      "an automated topic with one person",
      feed({ name: "payments-stream", topic: "Automated posts", humanMemberCount: 1 }),
      "description",
    ],
    [
      "a purpose naming an app across two words with one person",
      feed({ name: "perf", purpose: "Pings from New Relic", humanMemberCount: 1 }),
      "description",
    ],
  ] as const)("flags %s", (_, options, source) => {
    expect(botFeedSource(options)).toEqual(Option.some(source));
    expect(isBotFeed(options)).toBe(true);
  });

  it.each([
    ["product updates with one person", feed({ name: "product-updates", humanMemberCount: 1 })],
    [
      "a generic feed word with one person and no app",
      feed({ name: "eng-notifications-eu", humanMemberCount: 1 }),
    ],
    ["a bare feed word with one person and no app", feed({ name: "deploys", humanMemberCount: 1 })],
    ["a strong feed name with four people", feed({ name: "payments-alerts" })],
    [
      "company-notifications with 300 people",
      feed({ name: "company-notifications", humanMemberCount: 300 }),
    ],
    ["eng-ci with 40 people", feed({ name: "eng-ci", humanMemberCount: 40 })],
    [
      "stripe with 20 people and its app",
      feed({ name: "stripe", botMemberCount: 1, humanMemberCount: 20 }),
    ],
    ["github with its app among four people", feed({ name: "github", botMemberCount: 1 })],
    [
      "an integration with its app among four people",
      feed({ name: "github-payments", botMemberCount: 1 }),
    ],
    [
      "a vendor name split across tokens with its app among three people",
      feed({ name: "status-page", botMemberCount: 1, humanMemberCount: 3 }),
    ],
    [
      "a feed word with an app among three people",
      feed({ name: "deploys", botMemberCount: 1, humanMemberCount: 3 }),
    ],
    [
      "a feed prefix with two apps among five people",
      feed({ name: "ci-payments", botMemberCount: 2, humanMemberCount: 5 }),
    ],
    ["an integration name without an app among people", feed({ name: "github-payments" })],
    ["a feed word without an app member", feed({ name: "deploys", humanMemberCount: 3 })],
    [
      "a team channel with one app among people",
      feed({ name: "payments", botMemberCount: 1, humanMemberCount: 6 }),
    ],
    [
      "a topic channel with one app among people",
      feed({ name: "payments-checkout", botMemberCount: 1, humanMemberCount: 2 }),
    ],
    [
      "a channel with as many apps as people",
      feed({ name: "standup", botMemberCount: 1, humanMemberCount: 1 }),
    ],
    [
      "a strong feed name with as many apps as people",
      feed({ name: "alerts", botMemberCount: 2, humanMemberCount: 2 }),
    ],
    [
      "a purpose naming an app among several people",
      feed({ name: "incidents", purpose: "We triage Sentry alerts here", humanMemberCount: 5 }),
    ],
    [
      "a strong feed name whose membership is unknown",
      feed({ name: "payments-alerts", humanMemberCount: 0, membersKnown: false }),
    ],
    [
      "apps outnumbering people when membership is unknown",
      feed({ name: "payments", botMemberCount: 3, humanMemberCount: 0, membersKnown: false }),
    ],
    [
      "an integration name whose membership is unknown",
      feed({ name: "github-payments", humanMemberCount: 0, membersKnown: false }),
    ],
    [
      "an automated purpose whose membership is unknown",
      feed({ name: "payments", purpose: "Automated", humanMemberCount: 0, membersKnown: false }),
    ],
  ])("keeps %s", (_, options) => {
    expect(botFeedSource(options)).toEqual(Option.none());
    expect(isBotFeed(options)).toBe(false);
  });
});

describe("botFeedSource properties", () => {
  const describedArbitrary = FastCheck.record({
    name: FastCheck.constantFrom(
      "alerts",
      "payments-alerts",
      "company-notifications",
      "eng-ci",
      "github",
      "stripe",
      "deploys",
      "incidents",
      "product-updates",
      "payments",
    ),
    topic: FastCheck.constantFrom("", "Automated posts", "Notifications from Datadog"),
    purpose: FastCheck.constantFrom("", "Alerts from Sentry", "Ship it"),
  });

  const anyMembershipArbitrary = FastCheck.record({
    botMemberCount: FastCheck.nat(4),
    humanMemberCount: FastCheck.nat(6),
    membersKnown: FastCheck.boolean(),
  });

  const peopledMembershipArbitrary = FastCheck.integer({ min: 2, max: 400 }).chain(
    (humanMemberCount) =>
      FastCheck.record({
        botMemberCount: FastCheck.nat(humanMemberCount),
        humanMemberCount: FastCheck.constant(humanMemberCount),
        membersKnown: FastCheck.constant(true),
      }),
  );

  const unsampledArbitrary = FastCheck.constant({
    sampledMessageCount: null,
    botMessageCount: null,
    humanAuthorCount: null,
  });

  const sampleBelowMinimumArbitrary = FastCheck.nat(BOT_FEED_MIN_SAMPLED_MESSAGES - 1).chain(
    (sampledMessageCount) =>
      FastCheck.record({
        sampledMessageCount: FastCheck.constant(sampledMessageCount),
        botMessageCount: FastCheck.nat(sampledMessageCount),
        humanAuthorCount: FastCheck.nat(3),
      }),
  );

  const sampleWithVerdictArbitrary = FastCheck.integer({
    min: BOT_FEED_MIN_SAMPLED_MESSAGES,
    max: 200,
  }).chain((sampledMessageCount) =>
    FastCheck.record({
      sampledMessageCount: FastCheck.constant(sampledMessageCount),
      botMessageCount: FastCheck.nat(sampledMessageCount),
    }),
  );

  it.prop(
    "never calls a channel a feed without evidence when two or more people are in it and apps do not outnumber them",
    [
      describedArbitrary,
      peopledMembershipArbitrary,
      FastCheck.oneof(unsampledArbitrary, sampleBelowMinimumArbitrary),
    ],
    ([described, membership, sample]) => {
      const options = { ...described, ...membership, ...sample };

      expect(provenBotFeed(options)).toBe(false);
      expect(isBotFeed(options)).toBe(false);
    },
  );

  it.prop(
    "never calls a channel a feed without evidence when its membership is unknown",
    [
      describedArbitrary,
      anyMembershipArbitrary,
      FastCheck.oneof(unsampledArbitrary, sampleBelowMinimumArbitrary),
    ],
    ([described, membership, sample]) => {
      expect(isBotFeed({ ...described, ...membership, ...sample, membersKnown: false })).toBe(
        false,
      );
    },
  );

  it.prop(
    "never calls a channel a feed when evidence shows two or more people posting",
    [
      describedArbitrary,
      anyMembershipArbitrary,
      sampleWithVerdictArbitrary,
      FastCheck.integer({ min: 2, max: 20 }),
    ],
    ([described, membership, sample, humanAuthorCount]) => {
      const options = { ...described, ...membership, ...sample, humanAuthorCount };

      expect(provenBotFeed(options)).toBe(false);
      expect(isBotFeed(options)).toBe(false);
    },
  );

  it.prop(
    "never calls a channel a feed when a person wrote one of a few sampled messages",
    [
      describedArbitrary,
      anyMembershipArbitrary,
      FastCheck.integer({ min: 1, max: BOT_FEED_MIN_SAMPLED_MESSAGES - 1 }).chain(
        (sampledMessageCount) =>
          FastCheck.record({
            sampledMessageCount: FastCheck.constant(sampledMessageCount),
            botMessageCount: FastCheck.nat(sampledMessageCount - 1),
            humanAuthorCount: FastCheck.integer({ min: 1, max: 3 }),
          }),
      ),
    ],
    ([described, membership, sample]) => {
      expect(isBotFeed({ ...described, ...membership, ...sample })).toBe(false);
    },
  );
});

describe("a few sampled messages", () => {
  it("keeps a feed-named channel when a person wrote one of them", () => {
    expect(
      isBotFeed(
        feed({
          name: "company-notifications",
          humanMemberCount: 1239,
          sampledMessageCount: 4,
          botMessageCount: 0,
          humanAuthorCount: 3,
        }),
      ),
    ).toBe(false);
    expect(
      isBotFeed(
        feed({
          name: "stripe-eng-payments-sync",
          botMemberCount: 1,
          humanMemberCount: 37,
          sampledMessageCount: 1,
          botMessageCount: 0,
          humanAuthorCount: 1,
        }),
      ),
    ).toBe(false);
    expect(
      isBotFeed(
        feed({
          name: "deploy-alerts",
          humanMemberCount: 1,
          sampledMessageCount: 3,
          botMessageCount: 2,
          humanAuthorCount: 1,
        }),
      ),
    ).toBe(false);
  });

  it.each([
    ["three app messages and one member trust the name", 3, 1, Option.some("name")],
    ["three app messages and four members place the channel", 3, 4, Option.none()],
    ["nine app messages and one member trust the name", 9, 1, Option.some("name")],
    ["nine app messages and four members place the channel", 9, 4, Option.none()],
  ])("%s", (_, sampledMessageCount, humanMemberCount, source) => {
    const options = feed({
      name: "deploy-alerts",
      humanMemberCount,
      sampledMessageCount,
      botMessageCount: sampledMessageCount,
      humanAuthorCount: 0,
    });

    expect(botFeedSource(options)).toEqual(source);
    expect(provenBotFeed(options)).toBe(false);
  });
});

describe("looksLikeFeed", () => {
  it("spots feed-like names and descriptions without deciding the channel is a feed", () => {
    expect(looksLikeFeed({ name: "deploys", topic: "", purpose: "" })).toBe(true);
    expect(looksLikeFeed({ name: "linear-updates", topic: "", purpose: "" })).toBe(true);
    expect(looksLikeFeed({ name: "ops", topic: "", purpose: "Alerts from Datadog" })).toBe(true);
    expect(looksLikeFeed({ name: "design", topic: "Weekly crits", purpose: "" })).toBe(false);
  });
});
