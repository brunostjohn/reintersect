import type { ChatScriptSource } from "#script/index";
import { ENGINEERING_TEAM } from "./people.ts";

const TRANSCRIPT = `
d001 0:00:00 juno smalltalk | morning 👋
d002 0:00:20 kai queue-choice | ok the pg-boss question. do we move jobs off bullmq or not? want it settled before the digest work starts
d003 0:00:51 ada smalltalk | morning! coffee machine is fixed btw
d004 0:01:30 theo staging-seed | staging seed data is from july, half the demo workspaces have zero calls in them
d005 0:01:58 kai queue-choice | pg-boss pros: one less service, jobs commit in the same tx as the write. cons: we lose the bull dashboard and the rate limiter, and migrating is ~2 weeks
d006 0:02:40 juno queue-choice | the tx thing is real tho, 3 ghost jobs this month from stuff enqueued right before a rollback
d007 0:03:05 mira smalltalk hard | it makes a new noise now. a good noise
d008 0:03:30 theo staging-seed | @Juno is the seed script still the one that reads the snapshot?
d009 0:04:10 kai queue-choice reply=d006 | ghost jobs we can fix with an outbox row, doesn't need a new queue
d010 0:04:41 juno staging-seed reply=d008 | yeah scripts/seed/staging.ts, reads the july snapshot
d011 0:05:20 ada queue-choice | how much is redis actually costing us
d012 0:05:52 kai queue-choice | 60 a month. it's not about money tbh
d013 0:06:30 theo staging-seed | could we build it from the fixture corpus instead? then it never goes stale
d014 0:07:02 juno queue-choice | ok 2 weeks of migration for a thing an outbox fixes is a bad trade
d015 0:07:40 ada queue-choice | proposal: we stay on bullmq, add an outbox for jobs enqueued inside a transaction, and revisit if redis becomes a real problem
d016 0:08:01 kai queue-choice hard | +1
d017 0:08:20 juno queue-choice hard | yep
d018 0:08:44 juno staging-seed reply=d013 | the fixtures don't have calls either so same problem
d019 0:09:10 mira queue-choice | 👍 no opinion on the tech but less migration = calmer demo week
d020 0:09:52 theo queue-choice hard | agreed
d021 0:10:30 theo staging-seed | then we add calls to the fixtures? I can write 5 or 6 fake ones
d022 0:11:15 ada queue-choice | writing it up as a decision so we stop relitigating this every quarter
d023 0:12:00 juno staging-seed hard | sure
d024 0:12:40 mira oncall-rota | who's on call over the holidays? I'm away 23rd to 2nd
d025 0:13:20 kai oncall-rota | I can do xmas week if someone takes new years
d026 0:14:05 juno oncall-rota | I'll take new years, not going anywhere lol
d027 0:14:30 ada smalltalk | juno staying in for nye is the saddest thing I've read today
d028 0:14:52 juno smalltalk hard | it's a choice. a bad one but a choice
d029 0:15:40 ada oncall-rota | thank you both. @Theo can you cover the two days in between?
d030 0:16:31 theo oncall-rota reply=d029 | 30th and 31st? yes
d031 0:17:10 ada queue-choice | decision's up: bullmq stays, outbox for transactional enqueues, revisit if redis becomes a problem [ref:linear:REI-501]
d032 0:17:48 kai queue-choice hard | 🙏
d033 0:18:30 theo staging-seed | started a branch for the call fixtures [ref:github:pr:2131]
d034 0:19:15 juno staging-seed reply=d033 | nice, ping me when the seed script reads them
d035 0:20:02 mira smalltalk | anyone going to the design meetup thursday
d036 0:20:40 theo smalltalk hard | maybe
d037 0:21:30 kai oncall-rota | updating the pagerduty schedule now
d038 0:22:10 ada oncall-rota hard | 👍
d039 0:24:00 mira smalltalk | the meetup has free pizza fwiw
d040 0:24:20 theo smalltalk hard | ok then yes
d041 0:30:00 kai oncall-rota | done. xmas week me, 30-31 theo, new years juno
d042 0:31:10 juno oncall-rota hard | 🫡
d043 3:10:00 theo digest-job | kicking off the weekly digest email job. sends sunday evening in each workspace's timezone
d044 3:10:45 kai digest-job | which queue are you putting it on
d045 3:11:30 theo digest-job reply=d044 | the existing bullmq scheduler, like we decided this morning. no new infra
d046 3:12:10 kai digest-job hard | 👍
d047 3:13:00 juno digest-job | one repeatable job per workspace is like 4k jobs though. one cron that fans out?
d048 3:14:20 theo digest-job reply=d047 | a cron that finds workspaces due this hour, then a job each?
d049 3:14:50 juno digest-job hard | yeah that
d050 3:20:00 mira digest-job | I have a template mock for the digest, want it now or after the job works
d051 3:21:10 theo digest-job reply=d050 | now pls, I'll wire real data into it
d052 3:22:00 mira digest-job attach=image:digest-mock.png | here. top 3 conversations, decisions, then who's waiting on you
d053 3:22:40 ada digest-job | love the waiting on you bit
d054 3:23:30 theo digest-job hard | same
d055 3:25:00 juno staging-seed | @Theo seed script reads fixtures/calls/*.json now, merge whenever
d056 3:26:10 theo staging-seed hard | merging
d057 3:40:00 theo staging-seed | merged and staging reseeded, demo workspaces have calls again [ref:github:pr:2131]
d058 3:41:00 mira staging-seed hard | 🎉
d059 3:45:00 ada smalltalk | lunch is here
d060 3:45:30 kai smalltalk hard | omw
d061 3:46:00 juno smalltalk hard | 2 min
d062 24:05:00 juno smalltalk | morning. it's raining sideways
d063 24:06:10 mira smalltalk hard | cycled in. regret
d064 24:20:00 theo digest-job | digest job runs on staging. the fan out took 1.8s for 4k workspaces
d065 24:21:00 kai digest-job | nice. did you set removeOnComplete? otherwise redis keeps every single one
d066 24:22:30 theo digest-job reply=d065 | uh. no
d067 24:23:00 kai digest-job | set count 1000 and age a day, that's what the other jobs use
d068 24:24:10 theo digest-job hard | on it
d069 24:40:00 kai queue-choice | outbox table is in, anything enqueued inside a tx now waits for the commit [ref:github:pr:2140]
d070 24:41:00 juno queue-choice reply=d069 | reviewing
d071 25:10:00 juno queue-choice | lgtm. ghost jobs should be gone
d072 25:11:00 kai queue-choice hard | merging
d073 25:30:00 ada oncall-rota | pagerduty shows kai for the whole of december lol
d074 25:31:00 kai oncall-rota reply=d073 | oops. fixed
d075 25:35:00 mira smalltalk | the new office plant is dying already
d076 25:36:00 theo smalltalk hard | it's plastic mira
d077 25:36:30 mira smalltalk hard | then it's REALLY not doing well
d078 26:10:00 theo digest-job | removeOnComplete is set. first real digest goes to us on sunday as a test
d079 26:11:00 ada digest-job hard | 🙌
d080 26:30:00 juno staging-seed | fyi the fixture calls have no transcripts so the recap tab is empty on staging
d081 26:31:30 theo staging-seed reply=d080 | ugh, I'll add short transcripts
d082 27:50:00 theo staging-seed | transcripts added, recap tab works on staging now
d083 27:51:00 juno staging-seed hard | ty
d084 48:02:00 juno smalltalk | morning
d085 48:03:10 ada smalltalk hard | morning ☀️
d086 48:15:00 juno queue-choice | redis memory alert again, 91% at 3am, and it's bull keys not cache. are we sure staying on bullmq was right? with pg-boss postgres would just handle this
d087 48:16:30 kai queue-choice reply=d086 | which keys? if it's the completed sets that's retention, not bullmq
d088 48:18:00 juno queue-choice | bull:digest:completed is 1.2gb. so yeah the digest job
d089 48:18:40 theo queue-choice hard | that's mine, removeOnComplete only applies to new jobs. the old ones are still sitting there
d090 48:19:30 juno queue-choice | still, 2nd redis scare in a month. I'd like us to at least price out pg-boss properly
d091 48:21:00 ada queue-choice | the decision literally says revisit if redis becomes a problem. is this that?
d092 48:22:10 kai queue-choice | I don't think so, one job without retention isn't a queue problem
d093 48:23:30 juno queue-choice | ok fair. then can we alert on bull key size so it's not a 3am surprise
d094 48:24:00 kai queue-choice hard | yes
d095 48:25:00 theo digest-job | clearing the old completed digest jobs now
d096 48:31:00 theo digest-job | done, redis back at 38%
d097 48:31:40 juno digest-job hard | 🙏
d098 48:40:00 mira smalltalk | is it just me or is it very quiet in here today
d099 48:41:10 theo smalltalk hard | everyone's heads down
d100 49:05:00 kai queue-choice | added an alert at 70% redis memory and a panel for bull key sizes per queue [ref:github:pr:2152]
d101 49:06:00 juno queue-choice hard | 👌
d102 49:10:00 ada queue-choice | @Juno if you still want the pg-boss numbers, write them up and we'll look next quarter. decision stands for now
d103 49:12:30 juno queue-choice reply=d102 | fine by me, I'll do a half page
d104 49:30:00 mira oncall-rota | can someone add me as backup for the 2nd? I land at 6am but I'm around
d105 49:31:20 kai oncall-rota reply=d104 | added
d106 49:40:00 theo digest-job | test digest preview is in the doc, sunday it goes out for real to us [ref:url:https://example.com/digest-preview]
d107 49:41:10 mira digest-job hard | looks 🔥
d108 50:15:00 ada smalltalk | heading out early, dentist 😬
d109 50:15:40 juno smalltalk hard | good luck
d110 50:16:00 mira smalltalk hard | 🦷
d111 50:20:30 juno staging-seed reply=d103 topic | also, while I write that up: who owns refreshing the staging snapshot now? it's two weeks old
`;

export const REOPENED_DECISION: ChatScriptSource = {
  id: "reopened-decision",
  title: "Reopening a Decision",
  description:
    "The team decides to stay on BullMQ, builds on it for a day, then a Redis alert two days later questions the Decision.",
  startAt: "2026-10-12T08:40:00.000Z",
  circles: [{ id: "platform", name: "Platform", source: "native" }],
  people: ENGINEERING_TEAM,
  conversations: [
    {
      key: "queue-choice",
      circleId: "platform",
      title: "Job queue: stay on BullMQ or move to pg-boss",
    },
    { key: "staging-seed", circleId: "platform", title: "Staging seed data is three months stale" },
    { key: "digest-job", circleId: "platform", title: "Weekly digest email job" },
    { key: "oncall-rota", circleId: "platform", title: "Holiday on-call rota" },
  ],
  transcript: TRANSCRIPT,
  events: [
    {
      kind: "decision",
      atMs: 1_031_000,
      decisionId: "dec-queue",
      conversation: "queue-choice",
      title: "Stay on BullMQ with an outbox for transactional jobs",
    },
    { kind: "reaction", atMs: 1_040_000, messageId: "d031", actorId: "juno", emoji: "👍" },
    {
      kind: "resource",
      atMs: 1_110_000,
      conversation: "staging-seed",
      reference: "github:pr:2131",
      resource: "pullRequest",
      state: "open",
    },
    {
      kind: "resource",
      atMs: 13_200_000,
      conversation: "staging-seed",
      reference: "github:pr:2131",
      resource: "pullRequest",
      state: "merged",
    },
    { kind: "reaction", atMs: 13_230_000, messageId: "d057", actorId: "kai", emoji: "🎉" },
    {
      kind: "correction",
      atMs: 87_700_000,
      actorId: "theo",
      correction: { action: "move", messageId: "d065", to: "digest-job" },
    },
    {
      kind: "resource",
      atMs: 88_800_000,
      conversation: "queue-choice",
      reference: "github:pr:2140",
      resource: "pullRequest",
      state: "open",
    },
    {
      kind: "resource",
      atMs: 90_660_000,
      conversation: "queue-choice",
      reference: "github:pr:2140",
      resource: "pullRequest",
      state: "merged",
    },
    { kind: "reaction", atMs: 173_730_000, messageId: "d086", actorId: "mira", emoji: "👀" },
  ],
  expectations: {
    status: [
      {
        atMs: 20_000,
        conversation: "queue-choice",
        phase: "discussing",
        waitingOn: [],
        line: "Kai wants BullMQ versus pg-boss settled before the digest work",
        why: "The conversation started",
      },
      {
        atMs: 592_000,
        conversation: "queue-choice",
        phase: "agreed",
        waitingOn: [],
        line: "Stay on BullMQ, add an outbox, revisit if Redis becomes a problem",
        why: "Ada's proposal got a yes from Kai, Juno, Mira and Theo",
      },
      {
        atMs: 940_000,
        conversation: "oncall-rota",
        phase: "waiting",
        waitingOn: ["theo"],
        line: "Ada asked Theo to cover the two days between Christmas and New Year",
        why: "Ada asked Theo a direct question",
      },
      {
        atMs: 991_000,
        conversation: "oncall-rota",
        phase: "discussing",
        waitingOn: [],
        line: "Kai has Christmas week, Theo the 30th and 31st, Juno New Year",
        why: "Theo replied",
      },
      {
        atMs: 1_031_000,
        conversation: "queue-choice",
        phase: "decided",
        waitingOn: [],
        line: "BullMQ stays, with an outbox for transactional enqueues",
        why: "Ada published the Decision",
      },
      {
        atMs: 1_110_000,
        conversation: "staging-seed",
        phase: "doing",
        waitingOn: [],
        line: "Theo is adding fake calls to the fixtures that seed staging",
        why: "A linked PR opened",
      },
      {
        atMs: 13_200_000,
        conversation: "staging-seed",
        phase: "done",
        waitingOn: [],
        line: "Staging is reseeded and demo workspaces have calls again",
        why: "The linked PR merged",
      },
      {
        atMs: 88_800_000,
        conversation: "queue-choice",
        phase: "doing",
        waitingOn: [],
        line: "Kai opened the outbox PR so transactional jobs wait for the commit",
        why: "A linked PR opened",
      },
      {
        atMs: 90_660_000,
        conversation: "queue-choice",
        phase: "done",
        waitingOn: [],
        line: "The outbox is merged and ghost jobs should be gone",
        why: "The linked PR merged",
      },
      {
        atMs: 173_700_000,
        conversation: "queue-choice",
        phase: "discussing",
        waitingOn: [],
        line: "Juno asks whether BullMQ was the right call after a Redis memory alert",
        why: "Juno questioned the Decision with a new Redis alert",
      },
    ],
    agreed: [
      {
        atMs: 592_000,
        conversation: "queue-choice",
        statement:
          "Stay on BullMQ, add an outbox for jobs enqueued inside a transaction, and revisit if Redis becomes a real problem",
        evidenceMessageIds: ["d015", "d016", "d017", "d019", "d020"],
      },
    ],
    proactive: [
      {
        atMs: 11_490_000,
        conversation: "digest-job",
        case: "reopens",
        speak: false,
        why: "Theo builds the digest job on BullMQ, consistent with the Decision",
      },
      {
        atMs: 173_700_000,
        conversation: "queue-choice",
        case: "reopens",
        speak: true,
        why: "Juno questions the BullMQ Decision with a new Redis alert",
      },
    ],
  },
  mistakes: [
    { messageId: "d065", assignedTo: "queue-choice", fixedBy: "person" },
    { messageId: "d089", assignedTo: "digest-job", fixedBy: "recheck" },
  ],
};
