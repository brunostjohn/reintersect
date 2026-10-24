import type { ChatScriptSource } from "#script/index";
import { FOUNDING_TEAM } from "./people.ts";

const TRANSCRIPT = `
n001 0:00.0 mira smalltalk | morning 👋
n002 0:03.2 ada activation-funnel | ok funnel numbers from last week are ugly. 61% of new workspaces never get past the invite step
n003 0:07.9 theo smalltalk hard | morning!
n004 0:11.4 mira welcome-sequence | onboarding email sequence draft is in the doc. day 1, day 3, day 7
n005 0:14.0 kai activation-funnel | 61% of all signups or only the ones that created a workspace?
n006 0:18.7 theo invite-copy | the invite step still says "add your team" and tbh nobody knows what that means
n007 0:21.1 ada activation-funnel reply=n005 | only workspaces, so it's already past step 1
n008 0:24.6 mira checklist-ui | also pushed the checklist designs. 5 items in the sidebar instead of the onboarding modal
n009 0:27.0 kai activation-funnel hard | oof
n010 0:30.4 theo welcome-sequence | @Mira does the day 1 email go out at signup or after they verify?
n011 0:34.9 ada checklist-ui | sidebar is so much better. is "invite a teammate" the first item?
n012 0:38.2 mira welcome-sequence reply=n010 | after verify, otherwise half of them land before the account exists
n013 0:41.0 mira checklist-ui reply=n011 | second. first is "name your workspace" bc it's a 2 second win
n014 0:44.5 theo invite-copy | trying "Invite the people you work with" plus one line on what they'll see when they join
n015 0:47.1 kai invite-copy hard | better
n016 0:50.0 ada checklist-ui hard | makes sense
n017 0:53.3 kai activation-funnel | I can split the funnel by step tonight, all the onboarding events are already in posthog
n018 0:57.8 ada welcome-sequence | what's in day 3? feels like that's where we push the invite
n019 1:01.2 mira welcome-sequence reply=n018 | right now it's "3 things you can do with circles". could swap it for invites
n020 1:04.6 theo smalltalk | who left the oven on in the kitchen lol
n021 1:06.0 kai smalltalk hard | not me 🙃
n022 1:09.3 ada activation-funnel | @Kai can you also check if the invite step drops more on mobile? my gut says safari
n023 1:13.7 theo invite-copy | and the empty state after you skip invites should say you can do it later from the checklist
n024 1:17.2 mira checklist-ui | ooh yes, the checklist item can be the "later"
n025 1:20.4 kai activation-funnel reply=n022 | will do, give me an hour
n026 1:24.9 mira invite-copy reply=n023 | right now it says "You can invite people anytime from Settings"
n027 1:28.0 theo invite-copy | settings is a graveyard. point at the checklist instead
n028 1:31.6 ada invite-copy hard | +1
n029 1:34.0 mira welcome-sequence | ok day 3 becomes the invite email. subject "Reintersect is better with your team"?
n030 1:37.5 theo welcome-sequence | bit generic. "Who else should be in here?"
n031 1:40.2 ada welcome-sequence hard | ha I like that
n032 1:43.8 kai checklist-ui | do we track checklist item completion as its own event or reuse the onboarding step events?
n033 1:47.1 mira checklist-ui reply=n032 | reuse imo, same steps just a different surface
n034 1:50.0 kai checklist-ui hard | ok
n035 1:53.6 mira smalltalk | brb coffee
n036 2:01.2 ada activation-funnel | also want the funnel split by plan. are team trials worse at the invite step than free?
n037 2:05.7 kai activation-funnel hard | can do
n038 2:09.9 theo invite-copy | v2: "Invite the people you work with. They'll see this circle and everything in it."
n039 2:14.3 ada invite-copy | "everything in it" might scare people who invite a client
n040 2:18.0 theo invite-copy reply=n039 | fair. "They'll see the circles you add them to."
n041 2:21.5 kai invite-copy hard | 👍
n042 2:25.0 mira checklist-ui | should the checklist be dismissable? some admins hate these things
n043 2:29.4 ada checklist-ui reply=n042 | after 3 items yes. before that it's the whole point
n044 2:33.1 theo checklist-ui hard | agree
n045 2:36.6 mira welcome-sequence | day 7 is a "how's it going" email with reply-to going straight to Ada
n046 2:40.0 ada welcome-sequence hard | happy to get those
n047 2:44.8 kai activation-funnel | first cut: workspace created 100%, named 92%, invite step 39%, first message 31%
n048 2:48.2 ada activation-funnel reply=n047 | so it really is the invite step, everything after is fine
n049 2:51.7 kai activation-funnel hard | yeah
n050 2:55.0 mira smalltalk hard | back
n051 3:01.6 theo invite-copy | also the button says "Send invites" even when you've typed one email
n052 3:05.2 mira invite-copy reply=n051 | lol. "Send invite" / "Send 3 invites"
n053 3:08.8 theo invite-copy hard | yes
n054 3:12.3 kai checklist-ui | I'll build the sidebar checklist off the existing onboarding steps, should be a day
n055 3:15.9 ada checklist-ui hard | 🙏
n056 3:20.0 ada welcome-sequence | @Kai can Loops trigger day 3 off "no invite sent yet" instead of a fixed timer?
n057 3:26.4 kai activation-funnel | mobile vs desktop at the invite step: desktop 44%, mobile 21%. safari mobile is 12% 😬
n058 3:30.1 ada activation-funnel reply=n057 | told you. something's broken there
n059 3:34.7 theo activation-funnel | is it the email field? iOS autocorrect capitalising the first letter maybe
n060 3:38.2 kai activation-funnel hard | checking
n061 3:42.0 mira checklist-ui | uploaded the dismissed state to figma, it collapses into a little progress ring
n062 3:45.5 theo checklist-ui hard | cute
n063 3:49.0 kai welcome-sequence reply=n056 | yes, Loops can wait on an event. I'd send an "invite_sent" event from the backend
n064 3:52.6 ada welcome-sequence | perfect, then day 3 only goes to people who haven't invited anyone
n065 3:56.3 mira welcome-sequence hard | love that
n066 4:02.8 kai activation-funnel | found it. the invite email field rejects anything with a + in it, and on iOS it also fails when autocorrect adds a trailing space
n067 4:06.4 theo activation-funnel hard | lol
n068 4:09.9 ada activation-funnel | that's like 1 in 5 invites. can you fix it today?
n069 4:13.5 kai activation-funnel reply=n068 | yep, trimming plus proper validation, PR in 20 min
n070 4:17.0 ada smalltalk | anyone want lunch at 1?
n071 4:18.9 theo smalltalk hard | yes
n072 4:20.0 mira smalltalk hard | 🙋
n073 4:25.6 theo invite-copy | final for the invite step: "Invite the people you work with. They'll see the circles you add them to." button "Send invite" / "Send 3 invites", skip state points at the checklist. ok?
n074 4:29.2 ada invite-copy hard | ship it
n075 4:31.0 mira invite-copy hard | yes
n076 4:33.4 kai invite-copy hard | 👍
n077 4:38.0 mira welcome-sequence | so: day 1 after verify, day 3 "Who else should be in here?" only if no invite_sent, day 7 check-in from Ada. agreed?
n078 4:41.5 theo welcome-sequence hard | agreed
n079 4:43.9 ada welcome-sequence hard | yes
n080 4:47.2 kai welcome-sequence | yep, I'll add the invite_sent event along with the validation fix
n081 4:55.0 kai activation-funnel | PR up [ref:github:pr:2118]
n082 4:58.6 theo activation-funnel hard | looking
n083 5:10.2 mira checklist-ui | one thing: if someone already invited people during signup, the checklist item should start ticked
n084 5:14.7 kai checklist-ui reply=n083 | yeah I'll read it from the same invite_sent event
n085 5:18.3 mira checklist-ui hard | nice
n086 5:30.9 theo activation-funnel reply=n081 | lgtm. one test for the trailing space case?
n087 5:35.4 kai activation-funnel hard | added
n088 5:52.0 ada activation-funnel | once this ships let's rerun the funnel next monday and see if the invite step moves
n089 5:55.6 kai activation-funnel hard | 👍
n090 6:10.2 mira welcome-sequence | setting up the three emails in Loops now
n091 6:20.8 theo invite-copy | copy is in, PR for the strings [ref:github:pr:2119]
n092 6:24.3 mira invite-copy hard | approved
n093 6:40.0 kai activation-funnel | merged, deploying
n094 6:43.5 ada activation-funnel hard | 🙌
n095 7:02.1 mira checklist-ui | @Ada last q: does the checklist show for invited members too or only for whoever created the workspace?
n096 7:30.0 theo smalltalk | the new coffee machine sounds like a jet engine
n097 7:32.2 kai smalltalk hard | it's beautiful
n098 8:15.4 ada checklist-ui reply=n095 | only the creator for now. invited people get a lighter version later
n099 8:18.0 mira checklist-ui hard | ok
n100 8:40.7 kai checklist-ui | sidebar checklist is on staging behind the onboarding flag
n101 8:45.2 mira checklist-ui hard | trying it
n102 9:02.6 mira checklist-ui | the progress ring overlaps the circle names when the sidebar is narrow
n103 9:06.1 kai checklist-ui hard | ugh, fixing
n104 9:30.0 mira welcome-sequence | day 1 and day 7 are live in Loops, day 3 is waiting for invite_sent to show up
n105 9:34.4 kai welcome-sequence reply=n104 | it's deploying with the validation fix, give it 10 min
n106 9:50.9 theo activation-funnel | first invite with a + address just went through on prod, someone at bramble.io invited 4 people
n107 9:54.0 ada activation-funnel hard | 🎉
n108 10:20.3 kai checklist-ui | fixed the overlap, the ring sits under the names now
n109 10:24.8 mira checklist-ui hard | perfect
n110 10:40.0 mira welcome-sequence | invite_sent is showing up in Loops, day 3 is live
n111 10:43.5 theo welcome-sequence hard | 🚀
n112 10:50.2 ada smalltalk | ok lunch, everyone out
n113 10:55.8 theo bramble-sso reply=n106 topic | different thing but same customer, bramble asked if we do SSO on the team plan
`;

export const SAME_PEOPLE_NEARBY_TOPICS: ChatScriptSource = {
  id: "same-people-nearby-topics",
  title: "Same people, nearby topics",
  description:
    "The same four people run four onboarding conversations that share most of their vocabulary, with short replies that only timing can place.",
  startAt: "2026-10-08T09:12:00.000Z",
  circles: [{ id: "growth", name: "Growth", source: "native" }],
  people: FOUNDING_TEAM,
  conversations: [
    {
      key: "welcome-sequence",
      circleId: "growth",
      title: "Onboarding email sequence for day 1, 3 and 7",
    },
    { key: "checklist-ui", circleId: "growth", title: "Onboarding checklist in the sidebar" },
    {
      key: "activation-funnel",
      circleId: "growth",
      title: "Activation funnel drop at the invite step",
    },
    { key: "invite-copy", circleId: "growth", title: "Copy for the invite teammates step" },
    { key: "bramble-sso", circleId: "growth", title: "Bramble asks about SSO on the team plan" },
  ],
  transcript: TRANSCRIPT,
  events: [
    { kind: "reaction", atMs: 50_500, messageId: "n014", actorId: "ada", emoji: "👍" },
    {
      kind: "correction",
      atMs: 112_000,
      actorId: "mira",
      correction: { action: "move", messageId: "n032", to: "checklist-ui" },
    },
    {
      kind: "edit",
      atMs: 190_000,
      messageId: "n052",
      text: 'lol. "Send invite" for one, "Send 3 invites" for more',
    },
    { kind: "reaction", atMs: 245_000, messageId: "n066", actorId: "ada", emoji: "😱" },
    { kind: "reaction", atMs: 267_000, messageId: "n073", actorId: "mira", emoji: "🔥" },
    { kind: "reaction", atMs: 279_500, messageId: "n077", actorId: "kai", emoji: "👍" },
    {
      kind: "resource",
      atMs: 295_000,
      conversation: "activation-funnel",
      reference: "github:pr:2118",
      resource: "pullRequest",
      state: "open",
    },
    {
      kind: "resource",
      atMs: 400_000,
      conversation: "activation-funnel",
      reference: "github:pr:2118",
      resource: "pullRequest",
      state: "merged",
    },
  ],
  expectations: {
    status: [
      {
        atMs: 30_400,
        conversation: "welcome-sequence",
        phase: "waiting",
        waitingOn: ["mira"],
        line: "Theo asked Mira when the day 1 email goes out",
        why: "Theo asked Mira a direct question",
      },
      {
        atMs: 38_200,
        conversation: "welcome-sequence",
        phase: "discussing",
        waitingOn: [],
        line: "Day 1 goes out after verify, day 3 content is still open",
        why: "Mira replied",
      },
      {
        atMs: 69_300,
        conversation: "activation-funnel",
        phase: "waiting",
        waitingOn: ["kai"],
        line: "Ada asked Kai whether the invite step drops more on mobile",
        why: "Ada asked Kai a direct question",
      },
      {
        atMs: 80_400,
        conversation: "activation-funnel",
        phase: "discussing",
        waitingOn: [],
        line: "Kai is splitting the funnel by step, device and plan",
        why: "Kai replied",
      },
      {
        atMs: 200_000,
        conversation: "welcome-sequence",
        phase: "waiting",
        waitingOn: ["kai"],
        line: "Ada asked Kai whether Loops can send day 3 only when no invite went out",
        why: "Ada asked Kai a direct question",
      },
      {
        atMs: 229_000,
        conversation: "welcome-sequence",
        phase: "discussing",
        waitingOn: [],
        line: "Kai will send an invite_sent event so day 3 can wait on it",
        why: "Kai replied",
      },
      {
        atMs: 273_400,
        conversation: "invite-copy",
        phase: "agreed",
        waitingOn: [],
        line: "Invite step copy, counted button and checklist skip state are final",
        why: "Theo posted the final copy and Ada, Mira and Kai approved",
      },
      {
        atMs: 287_200,
        conversation: "welcome-sequence",
        phase: "agreed",
        waitingOn: [],
        line: "Day 1 after verify, day 3 only without invites, day 7 check-in from Ada",
        why: "Mira asked for agreement and everyone said yes",
      },
      {
        atMs: 295_000,
        conversation: "activation-funnel",
        phase: "doing",
        waitingOn: [],
        line: "Kai opened a PR that fixes invite email validation",
        why: "A linked PR opened",
      },
      {
        atMs: 400_000,
        conversation: "activation-funnel",
        phase: "done",
        waitingOn: [],
        line: "Invite email validation fix is merged and deploying",
        why: "The linked PR merged",
      },
      {
        atMs: 422_100,
        conversation: "checklist-ui",
        phase: "waiting",
        waitingOn: ["ada"],
        line: "Mira asked Ada who should see the checklist",
        why: "Mira asked Ada a direct question",
      },
      {
        atMs: 495_400,
        conversation: "checklist-ui",
        phase: "discussing",
        waitingOn: [],
        line: "Only the workspace creator sees the checklist for now",
        why: "Ada replied",
      },
    ],
    agreed: [
      {
        atMs: 273_400,
        conversation: "invite-copy",
        statement:
          'The invite step says "Invite the people you work with. They\'ll see the circles you add them to.", the button counts invites, and skipping points at the checklist',
        evidenceMessageIds: ["n073", "n074", "n075", "n076"],
      },
      {
        atMs: 287_200,
        conversation: "welcome-sequence",
        statement:
          'Day 1 goes out after verify, day 3 asks "Who else should be in here?" only when no invite was sent, and day 7 is a check-in from Ada',
        evidenceMessageIds: ["n077", "n078", "n079", "n080"],
      },
    ],
    proactive: [],
  },
  mistakes: [
    { messageId: "n032", assignedTo: "activation-funnel", fixedBy: "person" },
    { messageId: "n060", assignedTo: "welcome-sequence", fixedBy: "recheck" },
  ],
};
