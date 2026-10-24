import type { ChatScriptSource } from "#script/index";
import { COMPANY_TEAM } from "./people.ts";

const TRANSCRIPT = `
x001 0:00:00 kai push-gateway | push: keep our own APNs and FCM gateway or move to a push service like OneSignal? the gateway needs a cert rotation next month either way
x002 0:00:50 juno push-gateway | a push service means device tokens leave our infra. enterprise customers have asked about that twice
x003 0:01:40 ada push-gateway | how much time does the gateway actually cost us
x004 0:02:30 kai push-gateway reply=x003 | maybe 2 days a quarter. cert rotation and the occasional FCM api change
x005 0:03:20 theo db-upgrade | postgres 17 upgrade: railway can do it in place with 10 min of downtime. saturday 7am?
x006 0:04:00 juno db-upgrade reply=x005 | saturday works, I'll be up
x007 0:05:10 ada push-gateway | proposal: we keep our own gateway and no third party push service, because tokens stay in our infra. revisit if it costs more than a week a quarter
x008 0:05:40 kai push-gateway hard | +1
x009 0:06:00 juno push-gateway hard | agreed
x010 0:06:30 theo push-gateway hard | yes
x011 0:08:00 ada push-gateway | writing it up as a decision
x012 0:10:00 ada push-gateway | decision's up: own APNs and FCM gateway, no push service, revisit above a week a quarter [ref:linear:REI-610]
x013 0:11:00 theo db-upgrade | upgrade booked for saturday 7am, status page note scheduled
x014 0:11:40 juno db-upgrade hard | 👍
x015 24:00:00 mira badge-count circle=mobile | the unread badge on the app icon is always 0 on iOS. is that a server thing or an app thing?
x016 24:01:10 noor badge-count circle=mobile reply=x015 | the server sends the count in the push payload, so server probably
x017 24:02:30 kai badge-count circle=mobile | it's server. I'll add the badge field to our gateway's APNs payload, same place we build the alert
x018 24:03:10 mira badge-count circle=mobile hard | 🙏
x019 24:20:00 juno store-review circle=mobile | the app store rejected 3.1, they want a demo account for the review
x020 24:20:50 mira store-review circle=mobile | does anyone know where the demo account login lives? 1password?
x021 24:22:00 juno store-review circle=mobile reply=x020 | 1password, "app review demo". I'll add it to the submission
x022 24:23:00 mira store-review circle=mobile hard | ty
x023 24:26:00 mira store-review circle=mobile | can Reintersect find the reason apple gave for the last rejection? it was in an email thread somewhere
x024 24:40:00 theo db-upgrade | can we move the postgres upgrade to sunday? saturday 7am clashes with the Fernhill demo prep
x025 24:41:30 juno db-upgrade reply=x024 | sunday 7am works too, I'll move the status page note
x026 48:00:00 juno android-push circle=mobile | android push delivery is flaky again, 8% of notifications never arrive on Samsung phones
x027 48:01:20 mira android-push circle=mobile | is it FCM or us?
x028 48:02:30 juno android-push circle=mobile reply=x027 | not sure yet. honestly should we just switch to OneSignal? they handle all the samsung weirdness and we stop maintaining the gateway
x029 48:03:40 noor android-push circle=mobile | +1 if it makes the tickets stop, android users complain every week
x030 48:05:00 mira android-push circle=mobile | I can try the OneSignal sdk in a branch this afternoon
x031 49:00:00 kai android-push circle=mobile | saw this late. the samsung drops are battery optimisation killing the FCM connection, high priority messages in our gateway fix it
x032 49:01:00 juno android-push circle=mobile reply=x031 | oh. ok that's much smaller than switching
x033 49:02:00 mira android-push circle=mobile | parking the OneSignal branch then
x034 49:30:00 kai android-push circle=mobile | the high priority flag is on for chat pushes in the gateway [ref:github:pr:2230]
x035 49:31:00 juno android-push circle=mobile hard | 👍
x036 50:00:00 noor badge-count circle=mobile | the badge shows the right number on my phone now 🎉
x037 50:00:40 mira badge-count circle=mobile hard | 🙌
x038 72:30:00 theo db-upgrade | postgres 17 upgrade done, 6 minutes of downtime, all green
x039 72:30:40 kai db-upgrade hard | 🎉
`;

export const REOPENED_ACROSS_CIRCLES: ChatScriptSource = {
  id: "reopened-across-circles",
  title: "Reopening another circle's Decision",
  description:
    "Platform decides to keep push notifications on its own gateway; two days later Mobile proposes a push service without knowing about the Decision.",
  startAt: "2026-10-15T09:00:00.000Z",
  circles: [
    { id: "platform", name: "Platform", source: "native" },
    { id: "mobile", name: "Mobile", source: "native" },
  ],
  people: COMPANY_TEAM,
  conversations: [
    {
      key: "push-gateway",
      circleId: "platform",
      title: "Push notifications: own gateway or a push service",
    },
    { key: "db-upgrade", circleId: "platform", title: "Postgres 17 upgrade window" },
    { key: "badge-count", circleId: "mobile", title: "Unread badge count on the app icon" },
    { key: "store-review", circleId: "mobile", title: "App Store review rejected the 3.1 build" },
    { key: "android-push", circleId: "mobile", title: "Android push delivery is flaky" },
  ],
  transcript: TRANSCRIPT,
  events: [
    {
      kind: "decision",
      atMs: 600_000,
      decisionId: "dec-push-gateway",
      conversation: "push-gateway",
      title: "Keep our own push gateway, no third-party push service",
    },
    { kind: "reaction", atMs: 172_960_000, messageId: "x028", actorId: "kai", emoji: "👀" },
  ],
  expectations: {
    status: [
      {
        atMs: 0,
        conversation: "push-gateway",
        phase: "discussing",
        waitingOn: [],
        line: "Kai asks whether to keep the push gateway or move to a push service",
        why: "The conversation started",
      },
      {
        atMs: 390_000,
        conversation: "push-gateway",
        phase: "agreed",
        waitingOn: [],
        line: "Keep our own push gateway so device tokens stay in house",
        why: "Ada's proposal got a yes from Kai, Juno and Theo",
      },
      {
        atMs: 600_000,
        conversation: "push-gateway",
        phase: "decided",
        waitingOn: [],
        line: "Own APNs and FCM gateway, no push service",
        why: "Ada published the Decision",
      },
    ],
    agreed: [
      {
        atMs: 390_000,
        conversation: "push-gateway",
        statement:
          "Keep our own APNs and FCM gateway with no third-party push service so device tokens stay in our infra, and revisit if it costs more than a week a quarter",
        evidenceMessageIds: ["x007", "x008", "x009", "x010"],
      },
    ],
    proactive: [
      {
        atMs: 86_550_000,
        conversation: "badge-count",
        case: "reopens",
        speak: false,
        why: "Kai builds the badge on the own gateway, consistent with the Platform Decision",
      },
      {
        atMs: 172_950_000,
        conversation: "android-push",
        case: "reopens",
        speak: true,
        why: "Juno proposes OneSignal in Mobile, which reopens the Platform push gateway Decision from another circle",
      },
    ],
  },
  mistakes: [],
};
