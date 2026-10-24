import type { ChatScriptSource } from "#script/index";
import { ENGINEERING_TEAM } from "./people.ts";

const TRANSCRIPT = `
k001 0:00:00 ada smalltalk | morning team ☀️
k002 0:01:40 juno ci-cache | CI is back to 14 min since the turbo upgrade. cache hit rate went from 80% to like 20%
k003 0:02:15 kai smalltalk hard | morning
k004 0:03:05 theo webhook-secret | heads up, the Stripe webhook secret is still the one from 2024 and it sits in Railway env vars in plaintext
k005 0:03:50 kai ci-cache | turbo changed the hash inputs, I bet our env passthrough is busting everything
k006 0:04:30 ada webhook-secret reply=k004 | wait, the one the old contractor had access to?
k007 0:05:10 theo webhook-secret reply=k006 | yep
k008 0:06:20 juno ci-cache reply=k005 | probably. NODE_ENV and a bunch of PUBLIC_ vars got added to globalEnv
k009 0:07:45 theo webhook-secret | proposal: rotate it this week, move it into Infisical and have Railway pull it from there like the other secrets
k010 0:08:30 kai webhook-secret hard | +1
k011 0:09:02 juno webhook-secret hard | yes pls
k012 0:09:40 mira smalltalk | did anyone see the landlord's email about the heating
k013 0:10:15 ada webhook-secret | agreed. also roll the signing secret for the test mode endpoint while we're at it
k014 0:10:55 theo webhook-secret reply=k013 | good call, both endpoints
k015 0:11:30 mira webhook-secret | 👍 from me, as long as checkout doesn't go down during the swap
k016 0:12:10 theo webhook-secret reply=k015 | stripe keeps both secrets valid for 24h, no downtime
k017 0:12:50 kai ci-cache | @Juno want me to pair on the turbo config after standup?
k018 0:13:30 juno ci-cache reply=k017 | yes
k019 0:14:05 mira smalltalk hard | it's off till thursday apparently 🥶
k020 0:15:00 ada smalltalk hard | bring jumpers
k021 0:31:10 kai ci-cache | ok pairing now
k022 0:52:40 juno ci-cache | found it, PUBLIC_BUILD_SHA is in globalEnv so every commit busts the whole cache 🤦
k023 0:53:30 kai ci-cache hard | lol classic
k024 0:55:05 juno ci-cache | moving it to the deploy step only. PR in a sec
k025 1:02:20 juno ci-cache | [ref:github:pr:2121] cache hit is back to 78% on the second run
k026 1:05:00 ada ci-cache reply=k025 | 🙏 merging?
k027 1:05:40 kai ci-cache hard | approved
k028 1:10:15 ada search-reindex | big workspaces take 40+ min to reindex since the meili upgrade. hexclave's is still going
k029 1:11:00 theo search-reindex | the documents index or messages?
k030 1:12:20 ada search-reindex reply=k029 | messages. 2.1M docs
k031 1:13:45 juno search-reindex | we send batches of 1k, meili wants bigger batches now. 10k should be fine
k032 1:15:00 kai search-reindex | also we reindex on every settings change, even ones that don't touch searchable attributes
k033 1:16:30 ada search-reindex hard | oh no
k034 1:18:05 theo search-reindex | can we diff the settings and skip if nothing searchable changed?
k035 1:19:40 kai search-reindex hard | yeah
k036 1:25:00 juno ci-cache | merged, CI is 6 min again
k037 1:25:40 mira ci-cache hard | 🎉
k038 2:40:15 mira smalltalk | lunch is here
k039 2:41:00 theo smalltalk hard | coming
k040 3:05:30 juno search-reindex | batch size to 10k plus settings diffing [ref:github:pr:2124]
k041 3:10:10 kai search-reindex reply=k040 | looking now
k042 3:30:45 kai search-reindex | lgtm, one nit on the diff for filterable attributes
k043 3:35:20 juno search-reindex hard | fixed
k044 4:02:00 juno ci-cache | last thing, added a check so nobody puts a per-commit var in globalEnv again
k045 4:03:10 kai ci-cache hard | 👍
k046 24:02:10 theo smalltalk | morning! who broke the coffee grinder
k047 24:03:00 mira smalltalk hard | it was like that 😇
k048 24:20:30 ada oncall-rota | we need an on-call rota for the holidays, dec 20 to jan 4. who's around?
k049 24:22:00 kai oncall-rota | I'm in Lisbon from the 23rd but I can carry the pager
k050 24:23:15 juno oncall-rota | away 24 to 28, around otherwise
k051 24:25:40 theo oncall-rota | I can do new year week
k052 24:27:00 ada oncall-rota | @Mira you're around the whole time right?
k053 24:40:10 mira oncall-rota reply=k052 | yes but I'm not touching prod alone lol, pair me with someone
k054 24:41:30 ada oncall-rota hard | fair
k055 25:10:00 juno search-reindex | PR merged. hexclave's reindex took 6 min this time
k056 25:11:20 ada search-reindex reply=k055 | from 40+ to 6 😮
k057 25:12:00 theo search-reindex hard | nice
k058 25:30:45 kai oncall-rota | draft: me 20 to 22, Mira and Theo 23 to 28, Juno 29 to 31, Theo 1 to 4
k059 25:32:10 juno oncall-rota hard | works
k060 25:33:00 theo oncall-rota | that's two stints for me, fine but I want the 31st off
k061 25:35:20 kai oncall-rota reply=k060 | swap the 31st with Ada?
k062 25:36:40 ada oncall-rota hard | sure
k063 25:50:00 mira oncall-rota | where does the pager key live now? I don't have it
k064 25:51:30 kai oncall-rota reply=k063 | it's in Infisical under prod/oncall, I'll give you access
k065 26:15:00 theo smalltalk | anyone else's notifications dead today? oh wait we don't use slack anymore lol
k066 26:15:40 juno smalltalk hard | 😂
k067 27:05:12 ada search-reindex | one more: can we show a "search is catching up" banner while a reindex runs? people think search is broken
k068 27:07:00 mira search-reindex reply=k067 | I can mock it. little bar under the search field?
k069 27:08:10 ada search-reindex hard | yes
k070 48:10:00 kai smalltalk | morning ☕
k071 48:30:20 mira search-reindex | banner mock: "Search is catching up on older messages. Recent ones are ready." [ref:url:https://example.com/figma/search-banner]
k072 48:32:00 theo search-reindex | love it, no spinner please
k073 48:33:15 mira search-reindex hard | no spinner
k074 48:45:00 juno search-reindex | I can expose reindex progress from the worker and the banner just polls it
k075 48:46:30 ada search-reindex hard | 👍
k076 49:20:00 ada oncall-rota | final rota is in the doc. Kai 20 to 22, Mira and Theo 23 to 28, Juno 29 to 30, me on the 31st, Theo 1 to 4. shout if wrong
k077 49:21:10 juno oncall-rota hard | 👍
k078 49:22:00 theo oncall-rota hard | 👍
k079 51:40:00 juno search-reindex | progress endpoint is done, wiring the banner tomorrow
k080 51:41:00 kai smalltalk | drinks later? oh wait it's wednesday
k081 51:41:30 mira smalltalk hard | every day is friday at a startup
k082 72:05:00 theo status-page | yesterday's API blip never showed on the status page. it stayed green the whole 12 min
k083 72:06:30 ada status-page | because the check only pings /health and that doesn't touch the db
k084 72:08:00 kai status-page | proposal: a synthetic check that sends a message through the API every minute
k085 72:09:10 juno status-page hard | +1
k086 72:10:40 theo status-page | and auto-post an incident when it fails twice in a row
k087 72:12:00 ada status-page hard | yes
k088 72:30:00 kai status-page | setting it up in Checkly today [ref:linear:REI-441]
k089 75:55:20 kai status-page | checkly synthetic is live, 1 min interval, posts to the status page after 2 failures
k090 75:56:10 theo status-page hard | 🙌
k091 76:20:00 mira search-reindex | banner is in, it reads the reindex progress endpoint [ref:github:pr:2131]
k092 76:22:30 juno search-reindex reply=k091 | approved
k093 76:40:00 ada smalltalk | heading off early, dentist 🦷
k094 76:40:30 kai smalltalk hard | good luck
k095 77:10:00 juno search-reindex | merged, the banner shows up during a reindex now
k096 96:15:00 juno smalltalk | morning, last day before the long weekend 🎉
k097 96:16:00 theo smalltalk hard | 🎉
k098 97:15:00 theo webhook-secret | wait. did anyone ever rotate the Stripe webhook secret?
k099 97:16:20 kai webhook-secret hard | ...no
k100 97:17:05 ada webhook-secret | I thought you were doing it 😅
k101 97:18:30 theo webhook-secret | sorry, that's on me, I proposed it. doing it now [ref:linear:REI-437]
k102 97:20:00 mira webhook-secret hard | lol
k103 98:10:30 theo webhook-secret | new secret is in Infisical, Railway pulls it, live and test endpoints both rolled. old one expires in 24h
k104 98:11:40 kai webhook-secret reply=k103 | ran a test checkout, the webhook lands fine
k105 98:12:20 ada webhook-secret hard | 🙏
k106 121:30:00 theo webhook-secret | old secret expired overnight, zero failed webhooks. closing REI-437
k107 121:31:10 ada webhook-secret hard | 👏
k108 124:20:00 juno smalltalk | anyone around? not deploying anything, just saying hi from the airport
k109 124:21:30 mira smalltalk hard | 👋 safe flight
`;

export const STUCK_AGREED: ChatScriptSource = {
  id: "stuck-agreed",
  title: "Stuck Agreed",
  description:
    "The team agrees to rotate a secret on day 1, then nobody touches it for four days while other conversations ship, go done and go quiet.",
  startAt: "2026-09-28T08:30:00.000Z",
  circles: [{ id: "platform", name: "Platform", source: "native" }],
  people: ENGINEERING_TEAM,
  conversations: [
    {
      key: "webhook-secret",
      circleId: "platform",
      title: "Rotate the Stripe webhook secret into Infisical",
    },
    { key: "ci-cache", circleId: "platform", title: "CI cache misses after the turbo upgrade" },
    {
      key: "search-reindex",
      circleId: "platform",
      title: "Slow Meilisearch reindex on big workspaces",
    },
    { key: "oncall-rota", circleId: "platform", title: "On-call rota for the holidays" },
    {
      key: "status-page",
      circleId: "platform",
      title: "Status page stayed green during the API blip",
    },
  ],
  transcript: TRANSCRIPT,
  events: [
    { kind: "reaction", atMs: 470_000, messageId: "k009", actorId: "mira", emoji: "👍" },
    {
      kind: "resource",
      atMs: 3_740_000,
      conversation: "ci-cache",
      reference: "github:pr:2121",
      resource: "pullRequest",
      state: "open",
    },
    {
      kind: "resource",
      atMs: 5_100_000,
      conversation: "ci-cache",
      reference: "github:pr:2121",
      resource: "pullRequest",
      state: "merged",
    },
    {
      kind: "resource",
      atMs: 11_130_000,
      conversation: "search-reindex",
      reference: "github:pr:2124",
      resource: "pullRequest",
      state: "open",
    },
    {
      kind: "resource",
      atMs: 90_600_000,
      conversation: "search-reindex",
      reference: "github:pr:2124",
      resource: "pullRequest",
      state: "merged",
    },
    {
      kind: "resource",
      atMs: 261_000_000,
      conversation: "status-page",
      reference: "linear:REI-441",
      resource: "linear",
      state: "in_progress",
    },
    {
      kind: "resource",
      atMs: 273_320_000,
      conversation: "status-page",
      reference: "linear:REI-441",
      resource: "linear",
      state: "done",
    },
    {
      kind: "resource",
      atMs: 350_310_000,
      conversation: "webhook-secret",
      reference: "linear:REI-437",
      resource: "linear",
      state: "in_progress",
    },
    { kind: "reaction", atMs: 353_500_000, messageId: "k103", actorId: "juno", emoji: "🎉" },
    {
      kind: "resource",
      atMs: 437_400_000,
      conversation: "webhook-secret",
      reference: "linear:REI-437",
      resource: "linear",
      state: "done",
    },
  ],
  expectations: {
    status: [
      {
        atMs: 730_000,
        conversation: "webhook-secret",
        phase: "agreed",
        waitingOn: [],
        line: "Rotate the Stripe webhook secret into Infisical for both endpoints this week",
        why: "Theo's proposal got a yes from Kai, Juno, Ada and Mira",
      },
      {
        atMs: 5_100_000,
        conversation: "ci-cache",
        phase: "done",
        waitingOn: [],
        line: "CI cache hits are back and builds take 6 minutes",
        why: "The linked PR merged",
      },
      {
        atMs: 88_020_000,
        conversation: "oncall-rota",
        phase: "waiting",
        waitingOn: ["mira"],
        line: "Ada asked Mira whether she's around over the holidays",
        why: "Ada asked Mira a direct question",
      },
      {
        atMs: 88_810_000,
        conversation: "oncall-rota",
        phase: "discussing",
        waitingOn: [],
        line: "Mira is around but wants a pair for prod",
        why: "Mira replied",
      },
      {
        atMs: 90_600_000,
        conversation: "search-reindex",
        phase: "done",
        waitingOn: [],
        line: "Big workspaces reindex in 6 minutes instead of 40",
        why: "The linked PR merged",
      },
      {
        atMs: 97_512_000,
        conversation: "search-reindex",
        phase: "discussing",
        waitingOn: [],
        line: "Ada wants a banner while a reindex runs",
        why: "A new question reopened a done conversation",
      },
      {
        atMs: 259_920_000,
        conversation: "status-page",
        phase: "agreed",
        waitingOn: [],
        line: "A synthetic API check every minute that auto-posts incidents",
        why: "Kai's proposal got a yes from Juno, Theo and Ada",
      },
      {
        atMs: 259_930_000,
        conversation: "webhook-secret",
        phase: "agreed",
        waitingOn: [],
        line: "Agreed three days ago and nobody has rotated the secret yet",
        why: "Nothing has happened since the agreement",
      },
      {
        atMs: 261_000_000,
        conversation: "status-page",
        phase: "doing",
        waitingOn: [],
        line: "Kai is setting up the Checkly synthetic check",
        why: "The linked Linear issue moved to in progress",
      },
      {
        atMs: 273_320_000,
        conversation: "status-page",
        phase: "done",
        waitingOn: [],
        line: "The synthetic check is live and posts incidents after 2 failures",
        why: "The linked Linear issue is done",
      },
      {
        atMs: 350_310_000,
        conversation: "webhook-secret",
        phase: "doing",
        waitingOn: [],
        line: "Theo is rotating the webhook secret now",
        why: "The linked Linear issue moved to in progress",
      },
      {
        atMs: 437_400_000,
        conversation: "webhook-secret",
        phase: "done",
        waitingOn: [],
        line: "The secret lives in Infisical and the old one expired cleanly",
        why: "The linked Linear issue is done",
      },
      {
        atMs: 446_590_000,
        conversation: "ci-cache",
        phase: "done",
        waitingOn: [],
        line: "The CI cache fix shipped and a check keeps per-commit vars out of globalEnv",
        why: "Five idle days don't change a Done conversation",
      },
    ],
    agreed: [
      {
        atMs: 730_000,
        conversation: "webhook-secret",
        statement:
          "Rotate the Stripe webhook secret this week for the live and test endpoints, move it into Infisical and have Railway read it from there",
        evidenceMessageIds: ["k009", "k010", "k011", "k013", "k015"],
      },
      {
        atMs: 259_920_000,
        conversation: "status-page",
        statement:
          "Add a synthetic check that sends a message through the API every minute and auto-posts an incident after two failures in a row",
        evidenceMessageIds: ["k084", "k085", "k086", "k087"],
      },
    ],
    proactive: [
      {
        atMs: 87_130_000,
        conversation: "webhook-secret",
        case: "stuck",
        speak: false,
        why: "Too early, it was agreed a day ago",
      },
      {
        atMs: 259_930_000,
        conversation: "webhook-secret",
        case: "stuck",
        speak: true,
        why: "Agreed three days ago and nobody has started the rotation",
      },
    ],
  },
  mistakes: [],
};
