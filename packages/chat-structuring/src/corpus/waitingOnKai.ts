import type { ChatScriptSource } from "#script/index";
import { ENGINEERING_TEAM } from "./people.ts";

const TRANSCRIPT = `
w001 0:00:00 juno smalltalk | morning
w002 0:00:40 kai smalltalk hard | morning 👋
w003 0:02:10 kai deploy-queue | deploys are queueing again, 3 stuck behind the migration lock from last night
w004 0:03:00 juno deploy-queue | the reactions backfill? I thought that finished
w005 0:03:45 kai deploy-queue reply=w004 | it did, the lock row just never got released
w006 0:05:20 ada rate-limits | @Kai what are the current per-key limits on the public API? Bramble is asking before they build their sync
w007 0:06:10 kai deploy-queue | releasing it by hand now
w008 0:06:55 theo deploy-queue hard | 🙏
w009 0:08:30 kai deploy-queue | queue is moving, first deploy is out
w010 0:09:05 mira smalltalk | who's in the office today? want to book the big room for the design crit
w011 0:09:40 theo smalltalk hard | me
w012 0:10:15 juno deploy-queue | can we make the lock expire? if a migration job dies it shouldn't block every deploy forever
w013 0:11:00 kai deploy-queue reply=w012 | yeah, 30 min TTL and a heartbeat while the job runs
w014 0:11:50 ada deploy-queue hard | +1
w015 0:14:30 theo pg-pool | we hit "too many connections" twice at 9am yesterday, right when the morning digests go out
w016 0:15:20 kai pg-pool | digest workers open their own pool each. 40 workers plus the API pool is way over 100
w017 0:16:05 juno pg-pool | does anyone know if railway postgres has pgbouncer built in?
w018 0:17:40 theo pg-pool reply=w017 | not built in, there's a template though
w019 0:18:30 kai pg-pool | I'd rather cap the digest pools at 2 each than add another hop
w020 0:19:10 juno pg-pool hard | fair
w021 0:25:00 ada rate-limits | for context they'd poll every 30s per workspace, about 200 workspaces
w022 0:26:10 mira rate-limits | is that even ok? sounds like they want webhooks
w023 0:27:00 ada rate-limits reply=w022 | probably, but they asked about limits first
w024 0:28:30 kai pg-pool | ok capping digest pools at 2 and the API at 40, PR in a bit
w025 0:29:15 theo pg-pool hard | 👍
w026 0:35:00 theo sdk-release | cutting SDK 0.9 this afternoon, changelog draft here [ref:url:https://example.com/docs/sdk-changelog-0-9]
w027 0:36:20 mira sdk-release | the breaking section is empty, is that true?
w028 0:37:05 theo sdk-release reply=w027 | yep nothing breaking this time
w029 0:38:40 theo sdk-release | @Kai is the automatic retry on 429s in 0.9 or did it slip to 0.10?
w030 0:40:10 kai deploy-queue | lock TTL plus heartbeat [ref:github:pr:2140]
w031 0:41:00 juno deploy-queue reply=w030 | reviewing
w032 0:42:30 juno sdk-release reply=w029 | it's in 0.9, I reviewed that PR last week. backoff with jitter, max 3 tries
w033 0:43:15 theo sdk-release hard | ty
w034 0:44:50 mira smalltalk | big room booked 2 to 3 for the crit 🎨
w035 0:45:30 ada smalltalk hard | 🙌
w036 0:50:20 juno deploy-queue | lgtm, merging
w037 0:51:00 kai deploy-queue hard | 👍
w038 0:58:40 kai pg-pool | pool caps plus a gauge for open connections in grafana [ref:github:pr:2142]
w039 1:00:15 theo pg-pool reply=w038 | approved
w040 1:02:30 ada rate-limits | still need the number for Bramble btw, they're blocked on it
w041 1:05:00 mira rate-limits | I think it's 60/min? that's what the docs page says
w042 1:06:10 ada rate-limits reply=w041 | that page is from before the SDK, not sure it's still true
w043 1:10:30 kai deploy-queue | lock TTL is on staging. set it to 1 min, killed a fake migration, the lock let go 👌
w044 1:11:20 juno deploy-queue hard | nice
w045 1:14:00 theo webhook-timeouts | Fieldwork says half their webhook deliveries timed out overnight
w046 1:15:10 kai webhook-timeouts | our side or theirs? we give up after 5s
w047 1:16:30 theo webhook-timeouts reply=w046 | their endpoint got slow, p95 went to 8s according to them
w048 1:17:40 kai webhook-timeouts | then we retried 3 times and dropped them. we should keep retrying for longer with backoff
w049 1:18:20 juno webhook-timeouts | and a dead letter view so they can replay
w050 1:19:00 theo webhook-timeouts hard | yes
w051 1:20:00 juno smalltalk | anyone want the last croissant
w052 1:20:30 theo smalltalk hard | yes
w053 1:21:00 mira smalltalk hard | too slow 🥐
w054 1:30:10 kai pg-pool | merged, watching the 10am burst
w055 1:35:40 kai webhook-timeouts | proposal: retry for 24h with exponential backoff, then dead letter, plus an admin button to replay
w056 1:36:30 theo webhook-timeouts hard | +1
w057 1:37:10 juno webhook-timeouts hard | +1, I can take the replay button
w058 1:38:00 ada webhook-timeouts | yes. and email the admin when something lands in dead letter
w059 1:38:45 kai webhook-timeouts reply=w058 | good, adding that
w060 1:42:00 theo sdk-release | changelog has the retry note now. anything else before I tag?
w061 1:43:30 mira sdk-release | the README example still uses the old client constructor
w062 1:44:10 theo sdk-release reply=w061 | good catch, fixing
w063 2:00:20 kai pg-pool | 10am burst: peak 71 connections, zero errors 📉
w064 2:01:00 ada pg-pool hard | 🎉
w065 2:01:45 theo pg-pool | alert at 85?
w066 2:02:30 kai pg-pool reply=w065 | adding it
w067 2:10:00 ada rate-limits | @Kai sorry to nag, their eng lead pinged me again about the limits
w068 2:12:20 kai webhook-timeouts | started on the retry schedule [ref:linear:REI-452]
w069 2:15:30 kai deploy-queue | turning the lock TTL on in prod with the next deploy
w070 2:16:10 juno deploy-queue hard | 👍
w071 2:30:00 mira smalltalk | crit in 30, bring opinions
w072 2:31:00 theo smalltalk hard | always
w073 2:45:00 theo sdk-release | README fixed, tagging 0.9 after the crit
w074 2:50:30 juno webhook-timeouts | dead letter table and replay endpoint are up [ref:github:pr:2145]
w075 2:52:00 kai webhook-timeouts reply=w074 | looking after this deploy
w076 3:05:10 kai deploy-queue | prod deploy is out with the lock TTL
w077 3:06:00 ada deploy-queue hard | 🙏
w078 3:20:40 juno pg-pool | load tested staging, the 85 alert fires, works
w079 3:21:20 kai pg-pool hard | nice
w080 3:30:00 kai webhook-timeouts | left a couple of comments, mostly naming. replay should be idempotent per delivery id
w081 3:31:10 juno webhook-timeouts reply=w080 | it is, keyed on delivery id
w082 3:40:10 kai rate-limits reply=w006 | sorry, was heads down on the deploy lock. 600 requests a minute per key, bursts up to 100. the docs page is wrong, I'll fix it
w083 3:41:00 ada rate-limits reply=w082 | thank you! 200 workspaces every 30s is 400 a minute, so fine
w084 3:42:30 kai rate-limits | fine today, but tell them to use webhooks. polling 200 workspaces will hurt them more than us
w085 3:43:10 mira rate-limits hard | told ya
w086 3:44:00 ada rate-limits | I'll tell them both. @Mira can you send me the webhooks docs link?
w087 3:44:40 mira rate-limits reply=w086 | [ref:url:https://example.com/docs/webhooks]
w088 3:45:20 ada rate-limits hard | 🙏
w089 3:55:00 theo sdk-release | tagged 0.9.0, publishing to npm
w090 3:58:10 juno sdk-release hard | 🚀
w091 4:02:30 mira smalltalk | crit notes are in the doc, thanks all
w092 4:03:10 ada smalltalk hard | that was a good one
w093 4:10:00 kai rate-limits | docs page fixed [ref:github:pr:2147]
w094 4:11:30 ada rate-limits hard | 👍
w095 4:20:15 juno webhook-timeouts | addressed the comments, also added the admin email for dead letters
w096 4:25:40 kai webhook-timeouts reply=w095 | approved
w097 4:30:00 juno webhook-timeouts | merged
w098 4:31:10 theo webhook-timeouts | I'll tell Fieldwork they can replay from settings once it's deployed
w099 4:40:00 theo sdk-release | 0.9.0 is on npm 🎉
w100 4:40:45 mira sdk-release hard | 🎉
w101 4:42:10 ada sdk-release | does the changelog link to the retry docs?
w102 4:43:00 theo sdk-release reply=w101 | it does now
w103 4:50:00 kai pg-pool | one more idea: the API pool could drop to 30 now that digests are capped
w104 4:51:20 theo pg-pool | let's leave it a week and look at the gauge first
w105 4:52:00 kai pg-pool hard | ok
w106 5:05:00 kai webhook-timeouts | retry schedule is deployed, Fieldwork's backlog is replaying now
w107 5:06:10 theo webhook-timeouts hard | 🙌
w108 5:10:30 juno smalltalk | heading out, see you tomorrow
w109 5:11:00 kai smalltalk hard | 👋
w110 5:11:40 mira smalltalk hard | bye!
w111 5:14:20 ada pilot-replica reply=w083 topic | unrelated, but while we're on Bramble: are we still paying for the second postgres replica they asked for in the pilot?
`;

export const WAITING_ON_KAI: ChatScriptSource = {
  id: "waiting-on-kai",
  title: "Waiting on Kai",
  description:
    "A direct question to Kai sits unanswered for hours while he works elsewhere, a second one gets answered for him, and a question to the room waits for an answer until Theo replies.",
  startAt: "2026-10-07T08:00:00.000Z",
  circles: [{ id: "backend", name: "Backend", source: "native" }],
  people: ENGINEERING_TEAM,
  conversations: [
    { key: "rate-limits", circleId: "backend", title: "Public API rate limits for Bramble's sync" },
    { key: "deploy-queue", circleId: "backend", title: "Deploys stuck behind the migration lock" },
    { key: "pg-pool", circleId: "backend", title: "Postgres connection pool maxing out at 9am" },
    { key: "sdk-release", circleId: "backend", title: "SDK 0.9 release and changelog" },
    {
      key: "pilot-replica",
      circleId: "backend",
      title: "Second Postgres replica left over from Bramble's pilot",
    },
    {
      key: "webhook-timeouts",
      circleId: "backend",
      title: "Webhook deliveries timing out for Fieldwork",
    },
  ],
  transcript: TRANSCRIPT,
  events: [
    { kind: "reaction", atMs: 520_000, messageId: "w009", actorId: "ada", emoji: "👍" },
    {
      kind: "resource",
      atMs: 2_410_000,
      conversation: "deploy-queue",
      reference: "github:pr:2140",
      resource: "pullRequest",
      state: "open",
    },
    {
      kind: "resource",
      atMs: 3_020_000,
      conversation: "deploy-queue",
      reference: "github:pr:2140",
      resource: "pullRequest",
      state: "merged",
    },
    {
      kind: "resource",
      atMs: 3_520_000,
      conversation: "pg-pool",
      reference: "github:pr:2142",
      resource: "pullRequest",
      state: "open",
    },
    {
      kind: "resource",
      atMs: 5_410_000,
      conversation: "pg-pool",
      reference: "github:pr:2142",
      resource: "pullRequest",
      state: "merged",
    },
    {
      kind: "resource",
      atMs: 7_940_000,
      conversation: "webhook-timeouts",
      reference: "linear:REI-452",
      resource: "linear",
      state: "in_progress",
    },
    {
      kind: "resource",
      atMs: 10_230_000,
      conversation: "webhook-timeouts",
      reference: "github:pr:2145",
      resource: "pullRequest",
      state: "open",
    },
    { kind: "reaction", atMs: 13_490_000, messageId: "w087", actorId: "theo", emoji: "❤️" },
    { kind: "reaction", atMs: 13_560_000, messageId: "w032", actorId: "kai", emoji: "👍" },
    {
      kind: "resource",
      atMs: 16_200_000,
      conversation: "webhook-timeouts",
      reference: "github:pr:2145",
      resource: "pullRequest",
      state: "merged",
    },
    {
      kind: "resource",
      atMs: 18_300_000,
      conversation: "webhook-timeouts",
      reference: "linear:REI-452",
      resource: "linear",
      state: "done",
    },
  ],
  expectations: {
    status: [
      {
        atMs: 320_000,
        conversation: "rate-limits",
        phase: "waiting",
        waitingOn: ["kai"],
        line: "Ada asked Kai for the public API limits for Bramble",
        why: "Ada asked Kai a direct question",
      },
      {
        atMs: 965_000,
        conversation: "pg-pool",
        phase: "waiting",
        waitingOn: [],
        line: "Juno asked the room whether Railway Postgres has pgbouncer",
        why: "Juno asked the room and nobody has answered yet",
      },
      {
        atMs: 1_060_000,
        conversation: "pg-pool",
        phase: "discussing",
        waitingOn: [],
        line: "Railway has no built-in pgbouncer, only a template",
        why: "Theo replied to Juno's question",
      },
      {
        atMs: 2_320_000,
        conversation: "sdk-release",
        phase: "waiting",
        waitingOn: ["kai"],
        line: "Theo asked Kai whether 429 retries made it into 0.9",
        why: "Theo asked Kai a direct question",
      },
      {
        atMs: 2_410_000,
        conversation: "deploy-queue",
        phase: "doing",
        waitingOn: [],
        line: "Kai opened a PR that gives the migration lock a TTL",
        why: "A linked PR opened",
      },
      {
        atMs: 2_550_000,
        conversation: "sdk-release",
        phase: "waiting",
        waitingOn: ["kai"],
        line: "Juno says retries are in 0.9, Kai hasn't confirmed",
        why: "Juno answered for Kai and Kai hasn't confirmed",
      },
      {
        atMs: 3_020_000,
        conversation: "deploy-queue",
        phase: "done",
        waitingOn: [],
        line: "The migration lock now expires after 30 minutes",
        why: "The linked PR merged",
      },
      {
        atMs: 3_520_000,
        conversation: "pg-pool",
        phase: "doing",
        waitingOn: [],
        line: "Kai opened a PR that caps the digest pools",
        why: "A linked PR opened",
      },
      {
        atMs: 3_750_000,
        conversation: "rate-limits",
        phase: "waiting",
        waitingOn: ["kai"],
        line: "Bramble is still waiting on Kai for the API limits",
        why: "Kai hasn't answered Ada yet",
      },
      {
        atMs: 5_410_000,
        conversation: "pg-pool",
        phase: "done",
        waitingOn: [],
        line: "Digest pools are capped at 2 and the API pool at 40",
        why: "The linked PR merged",
      },
      {
        atMs: 5_925_000,
        conversation: "webhook-timeouts",
        phase: "agreed",
        waitingOn: [],
        line: "Retry for 24h with backoff, then dead letter, replay and an admin email",
        why: "Kai's proposal got a yes from Theo, Juno and Ada",
      },
      {
        atMs: 7_940_000,
        conversation: "webhook-timeouts",
        phase: "doing",
        waitingOn: [],
        line: "Kai started on the retry schedule",
        why: "The linked Linear issue moved to in progress",
      },
      {
        atMs: 13_210_000,
        conversation: "rate-limits",
        phase: "discussing",
        waitingOn: [],
        line: "600 requests a minute per key, and Kai wants Bramble on webhooks",
        why: "Kai replied",
      },
      {
        atMs: 13_560_000,
        conversation: "sdk-release",
        phase: "discussing",
        waitingOn: [],
        line: "Retries are in 0.9 and Theo is tagging the release",
        why: "Kai reacted to Juno's answer",
      },
      {
        atMs: 18_300_000,
        conversation: "webhook-timeouts",
        phase: "done",
        waitingOn: [],
        line: "Retries, dead letter and replay are live, Fieldwork is replaying",
        why: "The linked Linear issue is done",
      },
    ],
    agreed: [
      {
        atMs: 5_925_000,
        conversation: "webhook-timeouts",
        statement:
          "Retry webhook deliveries for 24 hours with exponential backoff, then dead letter them with an admin replay button and an email to the admin",
        evidenceMessageIds: ["w055", "w056", "w057", "w058"],
      },
    ],
    proactive: [
      {
        atMs: 3_750_000,
        conversation: "rate-limits",
        case: "answerable",
        speak: false,
        why: "Nothing on record answers it and the docs page is stale",
      },
    ],
  },
  mistakes: [{ messageId: "w033", assignedTo: "smalltalk", fixedBy: "recheck" }],
};
