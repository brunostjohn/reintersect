import type { ChatScriptSource } from "#script/index";

const TRANSCRIPT = `
y001 0:00:00 linnea smalltalk | morning all
y002 0:00:30 tamsin smalltalk hard | morning ☕
y003 0:02:00 linnea lumen | Lumen signed the pilot 🎉 20 seats, starting with their ops team
y004 0:02:40 elio lumen reply=y003 | amazing. who's the main contact?
y005 0:03:10 linnea lumen reply=y004 | Dana, she runs ops. she wants an invite link she can drop in their team channel
y006 0:03:45 tamsin lumen | I'd rather we do a call with Dana first than send a bare link, last time people signed up and never came back
y007 0:04:20 linnea lumen reply=y006 | fair, I'll offer her a 20 minute setup call
y008 0:04:40 elio lumen hard | 👍
y009 0:06:00 elio quarry-import | Quarry's workspace import is stuck at 60% again
y010 0:06:25 tamsin quarry-import reply=y009 | same channel as last time? the one with 40k messages?
y011 0:06:50 elio quarry-import reply=y010 | yep. Tomas says it's been sitting there since last night
y012 0:07:20 tamsin quarry-import | I'll restart it with the smaller batch size
y013 0:07:50 tamsin quarry-import | restarted
y014 0:08:20 linnea quarry-import | can someone tell Tomas's team when it's done? they demo it to their board tomorrow
y015 0:08:45 tamsin quarry-import reply=y014 | will do
y016 0:20:00 elio smalltalk | don't order food without me, I'm ten minutes away
y017 0:20:15 linnea smalltalk hard | no promises
y018 0:35:00 tamsin fernhill-setup | Fernhill booked their setup call for Thursday. they want the calendar and GitHub integrations on day one
y019 0:35:40 linnea fernhill-setup reply=y018 | GitHub is easy, calendar needs their admin to approve the app first
y020 0:36:10 tamsin fernhill-setup reply=y019 | I'll send their admin the approval steps today
y021 0:36:30 elio fernhill-setup | they also asked whether old Slack threads come across in the import
y022 0:37:00 tamsin fernhill-setup reply=y021 | yes, back to whenever they want, it just takes longer
y023 0:50:00 linnea smalltalk | why does everyone call Tamsin "Captain"?
y024 0:50:20 elio smalltalk | long story involving a canoe
y025 0:50:35 tamsin smalltalk | the canoe was fine. the lake was the problem
y026 0:50:50 linnea smalltalk | I need the full story at lunch
y027 0:51:05 elio smalltalk hard | it's better with drinks
y028 1:10:00 tamsin welcome-signe | everyone, Signe from Fernhill just joined the circle 👋
y029 1:10:30 linnea welcome-signe | hi Signe! welcome in, great to have you here
y030 1:10:50 elio welcome-signe | hey Signe 👋 shout if you need anything
y031 1:12:00 signe welcome-signe | thanks all! excited to get our team set up
y032 1:12:40 linnea welcome-signe reply=y031 | we'll walk you through everything on Thursday
y033 1:13:30 signe fernhill-setup | quick one before Thursday: our IT admin got an email about approving a calendar app, is that you?
y034 1:14:00 tamsin fernhill-setup reply=y033 | yes, that's us. approving it lets your calendars show up on day one
y035 1:14:20 signe fernhill-setup reply=y034 | done 👍
y036 1:30:00 elio smalltalk | we should rename this circle "Board Games" since it's all onboarding
y037 1:30:20 linnea smalltalk | Onboard and Bored
y038 1:30:35 tamsin smalltalk | Welcome Aboard-ing
y039 1:30:50 elio smalltalk hard | I hate all of you
y040 1:45:00 linnea orchard-trial | Orchard wants a trial for two teams, design and support. any reason not to?
y041 1:45:30 tamsin orchard-trial reply=y040 | only that support will want the helpdesk integration we don't have yet
y042 1:46:00 linnea orchard-trial reply=y041 | I'll start them on design and add support when it ships
y043 1:46:20 elio orchard-trial hard | makes sense
y044 2:30:00 tamsin smalltalk | flight change hell, 40 minutes on hold with the airline so far
y045 2:30:20 elio smalltalk | the hold music is a war crime
y046 2:31:00 tamsin smalltalk | they just hung up on me
y047 2:31:10 linnea smalltalk hard | noooo
y048 3:00:00 tamsin quarry-import | import finished, all 40k messages are in
y049 3:00:20 elio quarry-import hard | 🙌
y050 3:20:00 elio smalltalk | heading your way after I finish packing, 30 min
y051 3:20:15 tamsin smalltalk hard | 👍
y052 4:30:00 linnea lumen | fun one: remember how Dana asked for the invite link? she just reminded me, she wants to try it with her team this week
y053 4:30:40 tamsin lumen reply=y052 | did she ever book the setup call?
y054 4:31:05 linnea lumen reply=y053 | no, she wants to poke around first
y055 4:31:40 tamsin lumen | then let's make her an invite code instead of the open link, so we see who joins
y056 4:32:10 linnea lumen reply=y055 | ok, sending her one now
y057 4:32:30 elio lumen | and someone should be on hand when her team logs in, we don't have a self-serve tour yet
y058 4:33:00 linnea lumen reply=y057 | I'll be on it the moment they join
y059 4:33:20 tamsin lumen hard | 🙏
y060 4:50:00 signe fernhill-setup | our admin approved GitHub too, anything else we need before Thursday?
y061 4:50:30 tamsin fernhill-setup reply=y060 | nope, you're all set. see you Thursday
y062 4:50:45 signe fernhill-setup hard | 🙌
y063 5:10:00 linnea smalltalk | I'm in the back room if anyone needs me
y064 5:30:00 elio orchard-trial | Orchard's design team is in, 9 people so far
y065 5:30:20 linnea orchard-trial hard | nice
y066 5:45:00 linnea lumen | Dana's team is in, 6 people joined from the invite code
y067 5:45:30 tamsin lumen reply=y066 | 🎉 any questions from them yet?
y068 5:46:00 linnea lumen reply=y067 | just where the setup checklist lives, I showed them
y069 6:00:00 elio smalltalk | ok heading out, night all
y070 6:00:10 tamsin smalltalk hard | night
`;

export const CUSTOMER_RETURNS: ChatScriptSource = {
  id: "customer-returns",
  title: "Customers come back under other names",
  description:
    "An onboarding circle keeps one conversation per customer: a quiet customer returns hours later by its contact's name alone, a follow-up names the customer's founder instead of the company, a new member is welcomed, and personal plans and banter stay small talk.",
  startAt: "2026-10-21T08:30:00.000Z",
  circles: [{ id: "onboarding", name: "Onboarding", source: "native" }],
  people: [
    { id: "linnea", name: "Linnea", kind: "member" },
    { id: "tamsin", name: "Tamsin", kind: "member" },
    { id: "elio", name: "Elio", kind: "member" },
    { id: "signe", name: "Signe", kind: "external" },
  ],
  conversations: [
    { key: "lumen", circleId: "onboarding", title: "Lumen pilot and an invite for their ops team" },
    {
      key: "quarry-import",
      circleId: "onboarding",
      title: "Quarry's workspace import stuck at 60%",
    },
    {
      key: "fernhill-setup",
      circleId: "onboarding",
      title: "Fernhill setup call and day one integrations",
    },
    {
      key: "welcome-signe",
      circleId: "onboarding",
      title: "Welcome for Signe, who just joined from Fernhill",
    },
    { key: "orchard-trial", circleId: "onboarding", title: "Orchard trial for design and support" },
  ],
  transcript: TRANSCRIPT,
  events: [],
  expectations: {
    status: [
      {
        atMs: 10_800_000,
        conversation: "quarry-import",
        phase: "discussing",
        waitingOn: [],
        line: "Tamsin says the import finished with all 40k messages",
        why: "Tamsin said the import finished and nobody acknowledged it yet",
      },
      {
        atMs: 10_820_000,
        conversation: "quarry-import",
        phase: "done",
        waitingOn: [],
        line: "The import finished with all 40k messages in",
        why: "Elio acknowledged the finished import",
      },
    ],
    agreed: [],
    proactive: [],
  },
  mistakes: [],
};
