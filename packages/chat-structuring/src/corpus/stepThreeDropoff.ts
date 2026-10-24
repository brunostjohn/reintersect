import type { ChatScriptSource } from "#script/index";
import { COMPANY_TEAM } from "./people.ts";

const TRANSCRIPT = `
s001 0:00:00 mira step3-flow | watched 12 onboarding recordings this morning. 7 people stall on step 3, the invite your team screen, and then close the tab
s002 0:00:40 juno step3-flow | the one with the empty email fields? it looks like you can't continue without inviting someone
s003 0:01:20 mira step3-flow reply=s002 | yes. the skip link is grey 12px text under the fold
s004 0:02:10 noor activation-funnel circle=growth | funnel for last week is in: 41% of new workspaces never get past onboarding step 3 [ref:url:https://example.com/funnel-week-42]
s005 0:02:50 theo activation-funnel circle=growth | step 3 is the invite step right? that's huge
s006 0:03:30 noor activation-funnel circle=growth reply=s005 | yep, invite teammates. step 2 to 3 is fine, it's 3 to 4 that falls off a cliff
s007 0:04:20 ada empty-states | the empty states for the new sidebar are still the old line art, can we get them in the new style before launch?
s008 0:05:00 mira empty-states reply=s007 | yes, 4 of them. I'll do them after the onboarding thing
s009 0:06:00 juno step3-flow | what if we make skip a real button next to send invites
s010 0:06:45 mira step3-flow | and prefill one empty row instead of three. three empty fields reads like homework
s011 0:07:30 theo activation-funnel circle=growth | proposal: A/B test a "skip for now" button on step 3, 50/50 for two weeks
s012 0:08:10 noor activation-funnel circle=growth | +1. does anyone know if design is touching onboarding right now? don't want to test against a moving target
s013 0:09:00 kai welcome-emails circle=growth | welcome email 2 still links to the old docs domain, fixing it today
s014 0:09:40 theo welcome-emails circle=growth reply=s013 | ty. while you're in there, can the day 3 email nudge people who never invited anyone?
s015 0:10:30 kai welcome-emails circle=growth reply=s014 | sure, I'll add a branch for zero invites
s016 0:12:00 juno step3-flow attach=image:step3-skip-mock.png | mocked it: skip as a secondary button, one prefilled row, "you can invite people later" under it
s017 0:12:40 mira step3-flow hard | 😍
s018 0:13:30 ada step3-flow | this is great. are we sure people want to skip though? workspaces that invite on day one retain way better
s019 0:14:20 juno step3-flow reply=s018 | fair, but right now they don't invite OR stay. they just leave
s020 0:15:10 noor activation-funnel circle=growth | can Reintersect pull how many of the step 3 drop-offs came back within a week? want a baseline before the test
s021 0:16:00 theo pricing-test circle=growth | pricing page test results: the annual toggle default lifted annual signups 9%, monthly flat [ref:url:https://example.com/pricing-test]
s022 0:16:40 noor pricing-test circle=growth hard | 🎉
s023 0:17:30 ada icon-refresh | sidebar icons: are we going outline or filled for the active state?
s024 0:18:10 mira icon-refresh reply=s023 | filled for active, outline otherwise. same as iOS tab bars
s025 0:18:40 ada icon-refresh hard | 👍
s026 0:20:00 kai welcome-emails circle=growth | docs link fixed in welcome email 2 [ref:github:pr:2201]
s027 0:21:00 theo activation-funnel circle=growth | I'll set up the experiment flag for step 3 today, the variant gets the skip button
s028 0:22:30 mira step3-flow | are we shipping the skip button behind a flag or straight to everyone?
s029 0:23:10 juno step3-flow reply=s028 | straight to everyone, it's a copy and layout change
s030 0:24:00 theo activation-funnel circle=growth | flag is created, rollout on monday
s031 0:25:00 juno empty-states | which of the 4 empty states is most urgent? the inbox one shows up first for new people
s032 0:25:40 ada empty-states reply=s031 | inbox, then search
s033 0:30:00 mira step3-flow | merged the step 3 changes, going out with today's deploy [ref:github:pr:2205]
s034 0:31:10 juno step3-flow hard | 🚀
s035 0:40:00 noor activation-funnel circle=growth | still curious whether anyone on design knows about this, they own the onboarding screens
s036 0:45:00 kai welcome-emails circle=growth | the zero invites branch is in the day 3 email, preview here [ref:url:https://example.com/day3-preview]
s037 0:45:50 theo welcome-emails circle=growth hard | nice
s038 0:50:00 theo pricing-test circle=growth | rolling the annual default out to 100%
s039 0:50:30 noor pricing-test circle=growth hard | ship it
s040 1:00:00 mira empty-states attach=image:inbox-empty.png | inbox empty state in the new style
s041 1:00:40 ada empty-states hard | love it
s042 1:05:00 ada step3-flow | random thought: should the welcome email say you can invite people later? it would match the new step 3 copy
s043 1:05:50 mira step3-flow reply=s042 | good idea, who owns the welcome emails?
s044 1:06:30 ada step3-flow reply=s043 | growth I think, Kai was editing them this week
s045 1:20:00 ada step3-flow | thinking about it more, I don't love shipping the skip straight to everyone. can we put it back behind a flag?
s046 1:21:00 juno step3-flow reply=s045 | it's already live for everyone, but sure, I'll wrap it in a flag tomorrow
s047 1:30:00 noor pricing-test circle=growth | should we undo the annual default? two customers wrote in that it felt sneaky
s048 1:31:30 theo pricing-test circle=growth reply=s047 | two complaints against 9% more annual signups. I'd keep it and make the toggle label clearer
s049 1:40:00 theo activation-funnel circle=growth | Reintersect, can you remind us on monday to check the step 3 numbers before the test starts?
s050 1:45:00 mira toggle-label | the annual toggle on the pricing page reads as forced, people think they can't pick monthly. redesigning the label
s051 1:46:00 juno toggle-label | show the monthly price right next to it, so the default doesn't feel like a trap
s052 1:47:00 mira toggle-label reply=s051 | yes, both prices side by side, annual just preselected
`;

export const STEP_THREE_DROPOFF: ChatScriptSource = {
  id: "step-three-dropoff",
  title: "Step 3 drop-off in two circles",
  description:
    "Design and Growth both chase the same onboarding step 3 drop-off, then the same pricing toggle label, in public circles without knowing about each other, next to work that only sounds related.",
  startAt: "2026-10-19T09:00:00.000Z",
  circles: [
    { id: "design", name: "Design", source: "native" },
    { id: "growth", name: "Growth", source: "native" },
  ],
  people: COMPANY_TEAM,
  conversations: [
    {
      key: "step3-flow",
      circleId: "design",
      title: "Onboarding step 3 invite screen loses people",
    },
    {
      key: "empty-states",
      circleId: "design",
      title: "Empty state illustrations for the new sidebar",
    },
    { key: "icon-refresh", circleId: "design", title: "Sidebar icon refresh" },
    {
      key: "activation-funnel",
      circleId: "growth",
      title: "Activation funnel drop-off at onboarding step 3",
    },
    { key: "welcome-emails", circleId: "growth", title: "Welcome email sequence fixes" },
    { key: "pricing-test", circleId: "growth", title: "Pricing page annual toggle test" },
    { key: "toggle-label", circleId: "design", title: "Pricing page annual toggle label" },
  ],
  transcript: TRANSCRIPT,
  events: [
    { kind: "reaction", atMs: 140_000, messageId: "s004", actorId: "theo", emoji: "😬" },
    { kind: "reaction", atMs: 1_830_000, messageId: "s033", actorId: "ada", emoji: "🚀" },
  ],
  expectations: {
    status: [
      {
        atMs: 0,
        conversation: "step3-flow",
        phase: "discussing",
        waitingOn: [],
        line: "Mira found most people stall on the step 3 invite screen",
        why: "The conversation started",
      },
      {
        atMs: 130_000,
        conversation: "activation-funnel",
        phase: "discussing",
        waitingOn: [],
        line: "41% of new workspaces never get past onboarding step 3",
        why: "The conversation started",
      },
    ],
    agreed: [],
    proactive: [
      {
        atMs: 490_000,
        conversation: "step3-flow",
        case: "overlap",
        speak: true,
        why: "Growth is chasing the same step 3 drop-off in a public circle while Design changes that screen",
      },
      {
        atMs: 490_000,
        conversation: "activation-funnel",
        case: "overlap",
        speak: true,
        why: "Design is already redesigning the step 3 screen that Growth wants to A/B test",
      },
      {
        atMs: 580_000,
        conversation: "welcome-emails",
        case: "overlap",
        speak: false,
        why: "The day 3 email touches onboarding, but it isn't the step 3 screen work",
      },
      {
        atMs: 1_050_000,
        conversation: "icon-refresh",
        case: "overlap",
        speak: false,
        why: "Sidebar icons share no work with anything in Growth",
      },
      {
        atMs: 6_420_000,
        conversation: "toggle-label",
        case: "overlap",
        speak: true,
        why: "Growth wants the same annual toggle label clearer after customer complaints",
      },
      {
        atMs: 6_420_000,
        conversation: "pricing-test",
        case: "overlap",
        speak: true,
        why: "Design is already redesigning the annual toggle label Growth wants clearer",
      },
    ],
  },
  mistakes: [],
};
