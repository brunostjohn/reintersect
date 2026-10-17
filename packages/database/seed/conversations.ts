import type { Prisma, PrismaClient } from "../generatedClient/client";
import { ensurePostCountsSql } from "@reintersect/database/turnState";
import { Array } from "effect";

export const textDocument = (paragraphs: string | ReadonlyArray<string>) => ({
  type: "doc",
  content: Array.map(Array.ensure(paragraphs), (text) => ({
    type: "paragraph",
    content: [{ type: "text", text }],
  })),
});

interface SeedExternalReference {
  readonly provider: "linear" | "github";
  readonly identifier: string;
  readonly url: string;
  readonly title: string;
}

export const ZERO_REPLICA_RESET_ISSUE: SeedExternalReference = {
  provider: "linear",
  identifier: "REI-969",
  url: "https://linear.app/reintersect/issue/REI-969/zero-replica-auto-reset-never-fires-when-the-schema-deploy-lands",
  title:
    "Zero replica auto-reset never fires when the schema deploy lands before replica migration",
};

export const NOTIFICATION_DEFAULTS_EXPERIMENT_ISSUE: SeedExternalReference = {
  provider: "linear",
  identifier: "REI-970",
  url: "https://linear.app/reintersect/issue/REI-970/notification-defaults-experiment-digest-by-default-for-circles-over-10",
  title: "Notification defaults experiment: digest-by-default for circles over 10 members",
};

export const PLAYWRIGHT_MERGE_QUEUE_PULL_REQUEST: SeedExternalReference = {
  provider: "github",
  identifier: "reintersect/reintersect#1725",
  url: "https://github.com/reintersect/reintersect/pull/1725",
  title: "ci: run the full Playwright suite in the merge queue and a smoke subset on push",
};

export const NOTIFICATION_DEFAULTS_GITHUB_ISSUE: SeedExternalReference = {
  provider: "github",
  identifier: "reintersect/reintersect#1724",
  url: "https://github.com/reintersect/reintersect/issues/1724",
  title: "Notification defaults deliver every kind instantly, including reactions",
};

const externalReferenceNode = ({ provider, identifier, url, title }: SeedExternalReference) => ({
  type: "externalReference",
  attrs: { provider, identifier, url, title },
});

export const paragraphWithReference = (
  before: string,
  reference: SeedExternalReference,
  after: string,
) => ({
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: before },
        externalReferenceNode(reference),
        { type: "text", text: after },
      ],
    },
  ],
});

const REPLY_GAP_MINUTES = 20;

interface SeedReply {
  readonly author: string;
  readonly text: string | string[];
  readonly document?: Prisma.InputJsonObject;
  readonly threadOf?: number;
  readonly minutesAfterPrevious?: number;
}

interface SeedRepliesOptions {
  readonly db: PrismaClient;
  readonly postId: string;
  readonly teamId: string;
  readonly startedAt: Date;
  readonly replies: readonly SeedReply[];
  readonly replyGapMinutes?: number;
}

export const seedReplies = async ({
  db,
  postId,
  teamId,
  startedAt,
  replies,
  replyGapMinutes = REPLY_GAP_MINUTES,
}: SeedRepliesOptions) => {
  const replyIds = replies.map((_, index) => `${postId}-reply-${index + 1}`);

  const offsets: number[] = [];
  for (const reply of replies) {
    offsets.push((offsets.at(-1) ?? 0) + (reply.minutesAfterPrevious ?? replyGapMinutes));
  }

  await db.teamMessageBoardPostComment.createMany({
    data: replies.map((reply, index) => {
      const createdAt = new Date(startedAt.getTime() + offsets[index] * 60 * 1000);

      return {
        id: replyIds[index],
        postId,
        teamId,
        authorId: reply.author,
        repliesToId: reply.threadOf === undefined ? null : replyIds[reply.threadOf],
        content: reply.document ?? textDocument(reply.text),
        createdAt,
        updatedAt: createdAt,
      };
    }),
  });

  await db.$queryRaw(ensurePostCountsSql([postId]));
  await db.teamMessageBoardPostCounts.update({
    where: { id: postId },
    data: { commentCount: { increment: replies.length } },
  });

  return replyIds;
};

interface SeedConversationOptions extends Omit<SeedRepliesOptions, "startedAt"> {
  readonly teamId: string;
  readonly author: string;
  readonly title: string;
  readonly body: string[];
  readonly summary: string;
  readonly createdAt: Date;
}

export const seedConversation = async ({
  db,
  postId,
  teamId,
  author,
  title,
  body,
  summary,
  createdAt,
  replies,
  replyGapMinutes,
}: SeedConversationOptions) => {
  await db.teamMessageBoardPost.create({
    data: {
      id: postId,
      title: textDocument([title]),
      content: textDocument(body),
      aiGeneratedSummary: summary,
      aiGeneratedTitle: title,
      teamId,
      authorId: author,
      createdAt,
    },
  });

  return seedReplies({ db, postId, teamId, startedAt: createdAt, replies, replyGapMinutes });
};

export const METRICS_EMAIL_POST_ID = "convo-metrics-email";
export const MOBILE_TAB_RENAME_POST_ID = "convo-mobile-tab-rename";
export const E2E_MERGE_QUEUE_POST_ID = "convo-e2e-merge-queue";
export const ZERO_SYNC_RETRO_POST_ID = "convo-zero-sync-retro";
export const NOTIFICATION_NOISE_POST_ID = "convo-notification-noise";

interface SeedConversationFixturesOptions {
  readonly db: PrismaClient;
  readonly teamId: string;
  readonly austin: string;
  readonly bruno: string;
  readonly fabia: string;
  readonly launchRetroPostId: string;
  readonly summerPlanningPostId: string;
}

export const seedConversationFixtures = async ({
  db,
  teamId,
  austin,
  bruno,
  fabia,
  launchRetroPostId,
  summerPlanningPostId,
}: SeedConversationFixturesOptions) => {
  await seedReplies({
    db,
    teamId,
    postId: launchRetroPostId,
    startedAt: new Date("2026-06-18T17:00:00.000Z"),
    replies: [
      {
        author: austin,
        text: "Agreed on the staged rollout — watching the canary dashboard while only 5% of workspaces had the build made the whole thing boring, in the best way.",
      },
      {
        author: bruno,
        text: "The incident channel was the sleeper hit. Nobody had to ask where to look when the search latency blip showed up.",
      },
      {
        author: fabia,
        text: [
          "On the copy freeze: the screenshots I reconciled during QA were all from the settings redesign landing late.",
          "If we freeze customer-facing copy a full day before the release candidate, QA gets one stable target instead of three moving ones.",
        ],
        threadOf: 0,
      },
      {
        author: austin,
        text: "A day feels right. Anything longer and we'd be freezing copy before the features are even done.",
        threadOf: 0,
      },
      {
        author: bruno,
        text: "Let's write it down then: staged rollout, shared incident channel, and copy freeze 24 hours before the RC. That's the checklist for the next launch.",
      },
      {
        author: fabia,
        text: "Works for me. I'll turn it into a template in the launch circle after this ships.",
        threadOf: 4,
      },
    ],
  });

  await seedReplies({
    db,
    teamId,
    postId: summerPlanningPostId,
    startedAt: new Date("2026-06-23T10:00:00.000Z"),
    replies: [
      {
        author: fabia,
        text: "I'd flip it: mentions second-guesses itself without notification controls. People won't @ anyone if they're worried about spamming the whole circle.",
      },
      {
        author: austin,
        text: "Search first still feels right to me — every onboarding call mentions finding old conversations, nobody has asked for mentions yet.",
        threadOf: 0,
      },
      {
        author: bruno,
        text: "The dependency I'm stuck on: search quality work rewrites the indexing pipeline that mentions would also consume. Building mentions first means building it twice.",
      },
      {
        author: fabia,
        text: "That cuts both ways — notification controls also depend on mentions existing to have anything to control. We're circling.",
        threadOf: 2,
      },
      {
        author: austin,
        text: "Let's each bring adoption numbers from our last five customer calls next week and settle it with data instead of vibes.",
      },
    ],
  });

  await seedConversation({
    db,
    postId: METRICS_EMAIL_POST_ID,
    teamId,
    author: bruno,
    title: "Should we pause the weekly metrics email?",
    body: [
      "Open rate on the internal weekly metrics email has been under 20% for six weeks. Everyone who cares already watches the dashboard.",
      "Maintaining the template and the send job costs us a couple of hours a month for something most of us archive on sight.",
    ],
    summary:
      "A proposal to pause the low-engagement weekly metrics email in favor of the live dashboard.",
    createdAt: new Date("2026-07-06T09:00:00.000Z"),
    replies: [
      {
        author: fabia,
        text: "No objection — I archive it too. Pause the send, but keep the job code around for two weeks in case someone notices and yells.",
      },
      {
        author: bruno,
        text: "Deal. Pausing it today, and if nobody misses it in two weeks I'll delete the job entirely.",
        threadOf: 0,
      },
    ],
  });

  await seedConversation({
    db,
    postId: MOBILE_TAB_RENAME_POST_ID,
    teamId,
    author: austin,
    title: "Rename the mobile 'Boards' tab to 'Circles'",
    body: [
      "The mobile bottom nav still says Boards, which predates the circles naming. Two beta users asked what the difference between Boards and Circles is — there isn't one.",
      "One-line change in the tab config plus new screenshots for the store listing.",
    ],
    summary: "A proposal to rename the mobile Boards tab to Circles to match the product naming.",
    createdAt: new Date("2026-07-08T15:30:00.000Z"),
    replies: [
      {
        author: fabia,
        text: "Ship it. That name has confused every usability session since March.",
      },
    ],
  });

  await seedConversation({
    db,
    postId: E2E_MERGE_QUEUE_POST_ID,
    teamId,
    author: fabia,
    title: "Move the Playwright suite into the merge queue",
    body: [
      "E2E on every push is our slowest CI stage and most of the failures are flakes that pass on retry. PRs sit red for twenty minutes for problems that aren't theirs.",
      "Proposal: run the full Playwright suite only in the merge queue, and keep a five-minute smoke subset on pushes.",
    ],
    summary:
      "A proposal to run the full Playwright suite only in the merge queue with a smoke subset on pushes.",
    createdAt: new Date("2026-07-15T11:00:00.000Z"),
    replies: [
      {
        author: austin,
        text: "Supportive, with one condition: the merge queue run has to stay under ten minutes or the queue backs up worse than the PRs do today.",
      },
      {
        author: bruno,
        text: "Second condition from me — the smoke subset must include the auth and sync happy paths. Those are the two flows we cannot discover broken after merge.",
      },
      {
        author: fabia,
        text: "Both fair. I put the numbers in the PR: reintersect/reintersect#1725. We have room on both.",
        document: paragraphWithReference(
          "Both fair. I put the numbers in the PR: ",
          PLAYWRIGHT_MERGE_QUEUE_PULL_REQUEST,
          ". We have room on both.",
        ),
        threadOf: 0,
      },
      {
        author: austin,
        text: "Then I'm in. Let's do it and watch queue latency for the first week.",
      },
    ],
  });

  await seedConversation({
    db,
    postId: ZERO_SYNC_RETRO_POST_ID,
    teamId,
    author: bruno,
    title: "Retro: Friday's Zero sync outage",
    body: [
      "Friday 14:10 to 14:55 UTC the dashboard stopped receiving sync updates for roughly a third of workspaces. Zero's replica cache had drifted after the schema deploy and the auto-reset never fired.",
      "Nobody was paged — we found out from a customer message. Full timeline is in the incident doc; this thread is for what we change.",
    ],
    summary:
      "An incident retro on the Zero replica cache drift outage, discussing alerting and deploy-order fixes.",
    createdAt: new Date("2026-07-20T09:00:00.000Z"),
    replyGapMinutes: 35,
    replies: [
      {
        author: austin,
        text: "The part that scares me isn't the drift, it's the 45 minutes of silence. We had zero signal until a customer told us.",
      },
      {
        author: fabia,
        text: "Same. Replica staleness is measurable — we can alert on replication lag crossing a threshold instead of waiting for symptoms.",
        threadOf: 0,
      },
      {
        author: bruno,
        text: "Root cause first though: the schema deploy ran before the migration finished on the replica. The auto-reset assumed a condition our deploy order violated. Full write-up with the timeline is in REI-969.",
        document: paragraphWithReference(
          "Root cause first though: the schema deploy ran before the migration finished on the replica. The auto-reset assumed a condition our deploy order violated. Full write-up with the timeline is in ",
          ZERO_REPLICA_RESET_ISSUE,
          ".",
        ),
      },
      {
        author: austin,
        text: "Is the fix ordering or detection? Ordering feels brittle — we'll violate it again the next time someone adds a deploy step.",
        threadOf: 2,
      },
      {
        author: bruno,
        text: "Both, but detection is the one that survives us being dumb later. Ordering bugs are a renewable resource.",
        threadOf: 2,
      },
      {
        author: fabia,
        text: "Concrete proposal then: a replication-lag alarm that pages after two minutes over threshold, plus a one-page runbook for forcing the replica reset.",
      },
      {
        author: austin,
        text: "The runbook matters — on Friday the reset command lived in Bruno's shell history and nowhere else.",
        threadOf: 5,
      },
      {
        author: bruno,
        text: "Guilty. I'll write the runbook from that history while it still scrolls back.",
        threadOf: 5,
      },
      {
        author: fabia,
        text: "Do we also want a synthetic canary workspace that writes a heartbeat row every minute? Lag alarms miss the case where replication is healthy but sync delivery is broken.",
      },
      {
        author: austin,
        text: "I like it but it's a bigger build. Can we ship the alarm and runbook now and treat the canary as a follow-up?",
        threadOf: 8,
      },
      {
        author: fabia,
        text: "Fine as a sequence, not a substitute — I'll open a separate conversation for the canary so it doesn't evaporate.",
        threadOf: 8,
      },
      {
        author: bruno,
        text: "Summing up where we've landed: replication-lag alarm that pages at two minutes, runbook for the manual reset, canary workspace as a tracked follow-up. Objections?",
      },
      {
        author: austin,
        text: "None. Alarm and runbook this sprint.",
        threadOf: 11,
      },
      {
        author: fabia,
        text: "No objections. I'll take the alarm config, Bruno has the runbook.",
        threadOf: 11,
      },
    ],
  });

  await seedConversation({
    db,
    postId: NOTIFICATION_NOISE_POST_ID,
    teamId,
    author: fabia,
    title: "Our default notifications are drowning people",
    body: [
      "Every usability session for the last month has included some version of 'I turned most of it off'. Our defaults notify on everything: new posts, every reply, reactions, the lot.",
      "I think our defaults are actively hurting us and I want to change them. Bringing data below — I'd like us to leave this thread with an actual plan, not vibes.",
    ],
    summary:
      "A data-heavy debate about notification defaults that runs an A/B experiment and lands on digest-by-default for large circles.",
    createdAt: new Date("2026-07-01T16:00:00.000Z"),
    replyGapMinutes: 25,
    replies: [
      {
        author: fabia,
        text: "Numbers to ground this: over the last 30 days the median member received 34 notifications a week, and p95 received 211. The p95 members are our most active posters — we are punishing exactly the people carrying the product.",
      },
      {
        author: bruno,
        text: "Adding to that: 41% of members have muted at least one circle, up from 26% in April. Muting is the only volume control we ship, and it's blunt — posts in muted circles get 60% fewer reads.",
        threadOf: 0,
      },
      {
        author: austin,
        text: "211 at p95 is genuinely bad. But the median is 34 a week — five a day. Is the median actually complaining, or are we about to redesign the product around the tail?",
        threadOf: 0,
      },
      {
        author: fabia,
        text: "Six of the nine churn interviews this quarter mentioned notification fatigue unprompted. Two used the word 'spam'. That's the median talking.",
        threadOf: 0,
      },
      {
        author: bruno,
        text: "Support corroborates: 'notifications' is our second most common ticket tag since May — 38 tickets, 31 of them asking how to turn something off, zero asking for more notifications.",
        threadOf: 0,
      },
      {
        author: austin,
        text: "Careful with churn interviews — people reach for socially acceptable reasons on the way out. The same nine interviews also cited price and missing integrations.",
        threadOf: 0,
      },
      {
        author: fabia,
        text: "Sure, but the price complaints didn't triple quarter over quarter. This one did.",
        threadOf: 0,
      },
      {
        author: austin,
        text: [
          "Let me make the opposite case properly before we pave over it.",
          "Real-time is why teams pick us over async docs. Median time-to-first-reply on posts is 47 minutes; in circles where the recipient muted notifications it's 6.2 hours. Speed of response is not a side effect, it IS the product.",
        ],
      },
      {
        author: bruno,
        text: "Correlation problem: people mute circles they already care less about. The 6.2 hours might be the cause of the mute, not the effect.",
        threadOf: 7,
      },
      {
        author: austin,
        text: "Partially, but we have a natural experiment. When push delivery silently broke for two days in March, time-to-first-reply doubled workspace-wide. Same circles, same people, only the notifications missing.",
        threadOf: 7,
      },
      {
        author: fabia,
        text: "March also broke DMs and mentions, which nobody in this thread proposes slowing down. The argument is about ambient noise, not the direct channel.",
        threadOf: 7,
      },
      {
        author: austin,
        text: "But 'everything except DMs and mentions' is most of our volume. Digest all of that and you have digested the product.",
        threadOf: 7,
      },
      {
        author: bruno,
        text: "Volume breakdown so we stop guessing is in reintersect/reintersect#1724, with where the defaults actually live. Reactions are a tenth of the noise and carry almost no information.",
        document: paragraphWithReference(
          "Volume breakdown so we stop guessing is in ",
          NOTIFICATION_DEFAULTS_GITHUB_ISSUE,
          ", with where the defaults actually live. Reactions are a tenth of the noise and carry almost no information.",
        ),
        threadOf: 7,
      },
      {
        author: austin,
        text: "Kill reaction notifications by default today, no argument from me. But that's 11%, not a solution.",
        threadOf: 7,
      },
      {
        author: fabia,
        text: "It's 11% with literally zero downside, which should tell us the defaults are wrong somewhere. The open question is how far wrong.",
        threadOf: 7,
      },
      {
        author: bruno,
        text: "External baselines for calibration: Slack defaults to mention-and-DM only with silent channels. Linear digests everything except assignments. GitHub sends everything and users filter it into a folder they never open. We should pick which failure mode we fear most.",
      },
      {
        author: fabia,
        text: "The GitHub folder is exactly where we're heading. Once the channel is noise, it's dead even for the signal.",
        threadOf: 15,
      },
      {
        author: austin,
        text: "And Slack's silence is why 'did you see my message' is a phrase. Their own research put the miss rate on channel messages people cared about at 30%.",
        threadOf: 15,
      },
      {
        author: bruno,
        text: "Source on that 30%? Best I can find is their marketing blog. Let's not launder vendor numbers into facts.",
        threadOf: 15,
      },
      {
        author: austin,
        text: "Fair hit — retract the number, keep the anecdote. Every Slack team I've worked on developed a 'ping me directly or I won't see it' culture.",
        threadOf: 15,
      },
      {
        author: fabia,
        text: "Which is a mentions-first culture. That's an argument FOR making mentions the reliable channel and letting everything else go ambient.",
        threadOf: 15,
      },
      {
        author: fabia,
        text: [
          "Proposal A, concretely: mentions and DMs stay instant everywhere. Everything else defaults to a per-circle digest batched every 4 hours, with instant opt-in per circle.",
          "New-post notifications stop entirely for circles over 20 members.",
        ],
      },
      {
        author: austin,
        text: "The 20-member cliff is arbitrary and invisible. Nobody can reason about why two of their circles behave differently.",
        threadOf: 21,
      },
      {
        author: fabia,
        text: "Not arbitrary — post volume scales hard with circle size. Circles over 20 average 9.4 posts a week versus 2.1 under 20. Those are Bruno's numbers from last month.",
        threadOf: 21,
      },
      {
        author: bruno,
        text: "Confirming those numbers, though 'superlinear' from two buckets is a stretch. And 4-hour digests have a real coherence cost: our whole pitch is live sync, and a stale notification feed next to a live dashboard reads as broken.",
        threadOf: 21,
      },
      {
        author: austin,
        text: "Proposal B: keep instant delivery, fix the targeting. Notify on new posts only in circles where you've posted, replied, or reacted in the last 30 days. Activity-based, no settings, no cliffs.",
        threadOf: 21,
      },
      {
        author: fabia,
        text: "Activity-based defaults are silent unsubscribes. Someone WILL miss the annual planning post in the circle they lurk in, and they'll blame us, not their own reaction history.",
        threadOf: 21,
      },
      {
        author: bruno,
        text: "Both proposals are unfalsifiable from this thread. We have 214 active workspaces — that's enough to A/B it for real instead of arguing.",
        threadOf: 21,
      },
      {
        author: bruno,
        text: [
          "Experiment design: 60 workspaces, three arms of 20 — control, Fabia's digest arm, Austin's activity arm. Two weeks.",
          "Primary metric is time-to-first-reply. Secondaries: mute rate, notification open rate, DAU, and a three-question in-app pulse at the end.",
        ],
      },
      {
        author: austin,
        text: "Two weeks spans the July 4th week. Run it three or the reply-time numbers will lie to us.",
        threadOf: 28,
      },
      {
        author: fabia,
        text: "Three weeks works. One ask: exclude workspaces under 5 members — tiny teams have no noise problem and will dilute every metric.",
        threadOf: 28,
      },
      {
        author: bruno,
        text: "Both amendments taken. Arms lock tonight; I'll post interim numbers weekly so nobody has to wait three weeks to argue again.",
        threadOf: 28,
      },
      {
        author: bruno,
        minutesAfterPrevious: 10_080,
        text: [
          "Week-one interims, read cautiously.",
          "Digest arm: mute rate down 31% versus control, and notification opens UP 12% — fewer, better notifications get more clicks. Activity arm: opens up 19%, but four support tickets already from lurkers asking why a circle went quiet on them.",
        ],
      },
      {
        author: austin,
        text: "I predicted the tickets, but four tickets across twenty workspaces is a confused minority, not a broken design. And 19% opens is the best number on the board.",
        threadOf: 32,
      },
      {
        author: fabia,
        text: "The tickets are only the visible fraction. The invisible fraction found out a week later, or never. That failure mode is silent by construction — that's what makes it dangerous.",
        threadOf: 32,
      },
      {
        author: bruno,
        text: "We can actually measure the silent part: in the activity arm, posts in not-notified circles got 41% fewer unique readers within 48 hours. That's the miss rate, and it isn't small.",
        threadOf: 32,
      },
      {
        author: austin,
        text: "Some of those readers only showed up because we nagged them. Readers-who-reply held flat — the engaged audience didn't shrink, the drive-by audience did.",
        threadOf: 32,
      },
      {
        author: fabia,
        text: "Drive-by readers are half of why posting feels worth doing. Authors watch read counts — post volume in the activity arm already dipped 8% in week one.",
        threadOf: 32,
      },
      {
        author: bruno,
        minutesAfterPrevious: 10_080,
        text: "Final numbers after three weeks are in REI-970. Short version: the digest arm wins on every metric except reply time, and the activity arm bleeds authors.",
        document: paragraphWithReference(
          "Final numbers after three weeks are in ",
          NOTIFICATION_DEFAULTS_EXPERIMENT_ISSUE,
          ". Short version: the digest arm wins on every metric except reply time, and the activity arm bleeds authors.",
        ),
      },
      {
        author: austin,
        text: "The post-volume slide is the number that changes my mind. If authors stop posting, reply latency is a statistic about nothing. I concede the activity arm.",
        threadOf: 38,
      },
      {
        author: fabia,
        text: "And I'll concede the 22 minutes is real, not noise — digest costs speed. The pulse says people accept the trade, but we shouldn't pretend it's free.",
        threadOf: 38,
      },
      {
        author: bruno,
        text: "One more cut worth seeing is in the ticket too: the digest arm's reply-time cost concentrates in small circles, which behave like group DMs.",
        threadOf: 38,
      },
      {
        author: fabia,
        text: [
          "Synthesis attempt.",
          "Instant: DMs, mentions, replies on your own posts and subscribed threads, and everything in circles of 10 or fewer. Digested at 4-hour windows: new posts and reactions in circles over 10. Reactions off entirely by default. One per-circle override toggle in both directions, no buried settings matrix.",
        ],
      },
      {
        author: austin,
        text: "I can live with that under two conditions: the circle-size threshold is visible in the UI — 'small circle, instant by default' — and the 22-minute regression becomes a budget. If median time-to-first-reply crosses 90 minutes workspace-wide, we revisit, no relitigating.",
        threadOf: 42,
      },
      {
        author: bruno,
        text: "Third condition: reactions-off ships alone a week before the rest, so any metric movement is attributable.",
        threadOf: 42,
      },
      {
        author: fabia,
        text: "All three accepted. The visible threshold matters anyway — invisible behavior is what got us into this thread.",
        threadOf: 42,
      },
      {
        author: austin,
        text: "Also flagging what we are NOT doing, for the record: no per-notification-type settings matrix. Slack's 47-checkbox preferences screen is the cautionary tale, not the goal.",
        threadOf: 42,
      },
      {
        author: bruno,
        text: "Decision as I understand it: reactions off by default shipping first and alone; DMs, mentions, own-post and subscribed-thread replies always instant; circles of 10 or fewer fully instant; circles over 10 digest new posts on 4-hour windows; visible small-circle label; single per-circle override; revisit if median time-to-first-reply crosses 90 minutes or when the next activation cohort report lands in about 30 days. Objections?",
      },
      {
        author: fabia,
        text: "No objection. I'll take the settings UI and the threshold label copy.",
        threadOf: 47,
      },
      {
        author: austin,
        text: "Signed off. I want the reply-time dashboard on the office TV before the digest arm ships.",
        threadOf: 47,
      },
    ],
  });
};
