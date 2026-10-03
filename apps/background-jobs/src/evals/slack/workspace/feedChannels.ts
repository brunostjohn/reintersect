import type {
  ActiveDepartment,
  ChannelSpec,
  FeedName,
  GenerationContext,
} from "#evals/slack/workspace/types";
import { Array } from "effect";
import { mixedActivity } from "#evals/slack/workspace/activity";
import { COMPANY_CIRCLE } from "#evals/slack/workspace/commonChannels";
import {
  ALERT_APPS,
  BUSINESS_APP_FEEDS,
  BUSINESS_WEBHOOK_FEEDS,
  COMPANY_UPDATE_NAMES,
  GLOBAL_APP_FEEDS,
  HUMAN_ALERT_NAMES,
  HUMAN_UPDATE_NAMES,
  TECHNICAL_APP_FEEDS,
  TECHNICAL_WEBHOOK_FEEDS,
} from "#evals/slack/workspace/feedNames";
import {
  activeIn,
  fillTemplate,
  labelOf,
  makeSpec,
  optionalText,
  ownerFrom,
  pickMembers,
  repeat,
  uniqueIds,
} from "#evals/slack/workspace/specs";

const FEED_ACTIVITY = { medium: 15, high: 65 };

const ALERT_ACTIVITY = { medium: 40, high: 60 };

const UPDATE_ACTIVITY = { low: 15, medium: 55, high: 30 };

const TECHNICAL_FEED_SHARE = 0.7;

const GLOBAL_FEED_SHARE = 0.15;

const COMPANY_UPDATE_SHARE = 0.3;

const MIN_RESPONDERS = 3;

const appList = (apps: ReadonlyArray<string>) => Array.join(apps, " and ");

const feedOwner = (context: GenerationContext, technical: boolean) =>
  ownerFrom(
    context,
    Array.filter(context.org.teams, (team) => team.department.technical === technical),
  );

const followers = (context: GenerationContext, pool: ReadonlyArray<string>) =>
  pickMembers(context, {
    pool: context.prng.sample(pool, context.prng.int(1, 6)),
    share: 1,
  });

export const appFeeds = (context: GenerationContext, count: number) =>
  repeat(count, () => {
    const { prng, org } = context;
    const technical = prng.chance(TECHNICAL_FEED_SHARE);
    const owner = feedOwner(context, technical);
    const feeds = technical ? TECHNICAL_APP_FEEDS : BUSINESS_APP_FEEDS;
    const feed: FeedName = prng.chance(GLOBAL_FEED_SHARE)
      ? prng.pick(GLOBAL_APP_FEEDS)
      : prng.pick(feeds);

    return makeSpec({
      name: fillTemplate(feed.template, { s: prng.pick(owner.entry.stems) }),
      kind: "appFeed",
      circle: owner.circle,
      members: uniqueIds([
        ...prng.sample(org.bots, prng.int(1, 2)),
        ...followers(context, owner.pool),
      ]),
      purpose: optionalText(context, "Automated notifications"),
      activity: mixedActivity(context, FEED_ACTIVITY),
      posters: { _tag: "feed", apps: feed.apps },
    });
  });

export const webhookFeeds = (context: GenerationContext, count: number) =>
  repeat(count, () => {
    const { prng } = context;
    const technical = prng.chance(TECHNICAL_FEED_SHARE);
    const owner = feedOwner(context, technical);
    const feed = prng.pick(technical ? TECHNICAL_WEBHOOK_FEEDS : BUSINESS_WEBHOOK_FEEDS);

    return makeSpec({
      name: fillTemplate(feed.template, { s: prng.pick(owner.entry.stems) }),
      kind: "webhookFeed",
      circle: owner.circle,
      members: followers(context, owner.pool),
      purpose: optionalText(context, `Posts from ${appList(feed.apps)}`),
      activity: mixedActivity(context, FEED_ACTIVITY),
      posters: { _tag: "feed", apps: feed.apps },
    });
  });

export const humanAlerts = (context: GenerationContext, count: number) =>
  repeat(count, () => {
    const { prng, org } = context;
    const owner = feedOwner(context, true);
    const apps = prng.pick(ALERT_APPS);

    return makeSpec({
      name: fillTemplate(prng.pick(HUMAN_ALERT_NAMES), { s: prng.pick(owner.entry.stems) }),
      kind: "humanAlerts",
      circle: owner.circle,
      members: uniqueIds([
        ...prng.sample(activeIn(context, owner.pool), prng.int(MIN_RESPONDERS, 10)),
        ...pickMembers(context, { pool: owner.pool, share: 0.2, noise: 2, botChance: 0.6 }),
        ...prng.sample(org.bots, prng.int(0, 1)),
      ]),
      purpose: optionalText(context, `Alerts from ${appList(apps)}, triaged by whoever is on call`),
      activity: mixedActivity(context, ALERT_ACTIVITY),
      posters: { _tag: "alerts", apps },
    });
  });

const updateChannel = (
  context: GenerationContext,
  departments: Array.NonEmptyReadonlyArray<ActiveDepartment>,
) => {
  const { prng, org } = context;
  const department = prng.weighted(departments, (candidate) => candidate.entry.weight);

  if (prng.chance(COMPANY_UPDATE_SHARE)) {
    return makeSpec({
      name: prng.pick(COMPANY_UPDATE_NAMES),
      kind: "humanUpdates",
      circle: COMPANY_CIRCLE,
      members: prng.subset(org.humans, 0.5 + prng.float() * 0.4),
      purpose: optionalText(context, "What shipped and what changed this week"),
      activity: mixedActivity(context, UPDATE_ACTIVITY),
    });
  }

  return makeSpec({
    name: fillTemplate(prng.pick(HUMAN_UPDATE_NAMES), { s: prng.pick(department.entry.stems) }),
    kind: "humanUpdates",
    circle: `dept:${department.entry.slug}`,
    members: pickMembers(context, {
      pool: department.pool,
      share: 0.6 + prng.float() * 0.3,
      min: MIN_RESPONDERS,
      noise: 2,
    }),
    purpose: optionalText(context, `Updates from ${labelOf(department.entry.slug)}`),
    activity: mixedActivity(context, UPDATE_ACTIVITY),
  });
};

export const humanUpdates = (context: GenerationContext, count: number) =>
  Array.match(context.org.departments, {
    onEmpty: () => Array.empty<ChannelSpec>(),
    onNonEmpty: (departments) => repeat(count, () => updateChannel(context, departments)),
  });
