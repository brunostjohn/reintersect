import type {
  CallCancelledEmail,
  CallInviteEmail,
  CallMovedEmail,
  CallRecapEmail,
  CallReminderEmail,
  LoginCodeEmail,
  MagicLinkEmail,
  NewOrgAdminEmail,
  OrgInviteEmail,
  YoureInEmail,
} from "#index";

type Fixture<Email extends (props: never) => unknown> = Omit<Parameters<Email>[0], "assetOrigin">;

const ADA = { name: "Ada Lovelace", seed: "cm8ada0lovelace01" };

const ACME = { name: "Acme", seed: "cm8acme0workspace1" };

const GRACE = { name: "Grace Hopper", seed: "cm8grace0hopper01" };

export const WORKSPACE_LOGO_PATH = "/apple-touch-icon-180x180.png";

export const MAGIC_LINK: Fixture<typeof MagicLinkEmail> = {
  url: "https://app.reintersect.com/auth/magic-link?token=sample",
};

export const LOGIN_CODE: Fixture<typeof LoginCodeEmail> = { validationCode: "482913" };

export const ORG_INVITE: Fixture<typeof OrgInviteEmail> = {
  url: "https://app.reintersect.com/auth/accept-invite?id=sample",
  inviterName: "Ada Lovelace",
  sender: ADA,
  workspace: ACME,
};

export const ORG_INVITE_WITHOUT_LOGO: Fixture<typeof OrgInviteEmail> = {
  ...ORG_INVITE,
  workspace: { name: "Northwind", seed: "cm8northwind00001" },
};

export const NEW_ORG_ADMIN: Fixture<typeof NewOrgAdminEmail> = {
  url: "https://app.reintersect.com",
  workspaceName: "Northwind",
};

export const YOURE_IN: Fixture<typeof YoureInEmail> = {
  url: "https://app.reintersect.com/auth?email=ada%40acme.com",
  name: "Ada Lovelace",
  sender: GRACE,
};

export const CALL_INVITE: Fixture<typeof CallInviteEmail> = {
  url: "https://shared.reintersect.com/call/sample?invite=sample",
  inviterName: "Ada Lovelace",
  sender: ADA,
  workspace: ACME,
  callTitle: "Onboarding walkthrough",
  startsAtLabel: "Fri, Oct 2 at 3:00 PM Irish Standard Time",
  durationMinutes: 30,
  note: "We'll walk through the new flow and pick what ships first.",
  rsvpUrls: {
    going: "https://shared.reintersect.com/rsvp/sample?choice=going",
    maybe: "https://shared.reintersect.com/rsvp/sample?choice=maybe",
    declined: "https://shared.reintersect.com/rsvp/sample?choice=declined",
  },
  googleCalendarUrl: "https://calendar.google.com/calendar/render?action=TEMPLATE",
  noun: "meeting",
};

export const CALL_INVITE_LIVE: Fixture<typeof CallInviteEmail> = {
  url: "https://shared.reintersect.com/call/sample?invite=sample",
  inviterName: "Ada Lovelace",
  sender: ADA,
  workspace: ACME,
  noun: "meeting",
};

export const CALL_MOVED: Fixture<typeof CallMovedEmail> = {
  url: "https://shared.reintersect.com/call/sample?invite=sample",
  moverName: "Ada Lovelace",
  sender: ADA,
  workspace: ACME,
  callTitle: "Onboarding walkthrough",
  startsAtLabel: "Fri, Oct 2 at 3:00 PM Irish Standard Time",
  previousStartsAtLabel: "Thu, Oct 1 at 11:00 AM Irish Standard Time",
  durationMinutes: 30,
  rsvpUrls: CALL_INVITE.rsvpUrls,
  googleCalendarUrl: CALL_INVITE.googleCalendarUrl,
  noun: "meeting",
};

export const CALL_CANCELLED: Fixture<typeof CallCancelledEmail> = {
  inviterName: "Ada Lovelace",
  sender: ADA,
  workspace: ACME,
  callTitle: "Onboarding walkthrough",
  startsAtLabel: "Fri, Oct 2 at 3:00 PM Irish Standard Time",
  noun: "meeting",
};

export const CALL_REMINDER: Fixture<typeof CallReminderEmail> = {
  url: "https://shared.reintersect.com/call/sample",
  workspace: ACME,
  startsAtLabel: "Fri, Oct 2 at 2:00 PM UTC",
  sender: ADA,
  noun: "meeting",
};

export const CALL_RECAP: Fixture<typeof CallRecapEmail> = {
  url: "https://shared.reintersect.com/call/sample",
  callTitle: "Pilot kickoff",
  workspace: ACME,
  sender: ADA,
  noun: "meeting",
  headline: "Northwind wants a four-week pilot before they commit",
  overview:
    "Priya's team liked the recap view and wants a pilot with one team. SSO is the blocker for a wider rollout, and they asked for pilot pricing for 40 seats.",
  counterpart: "Northwind",
  sections: [
    {
      kind: "nextSteps",
      steps: [
        {
          text: "Share the security questionnaire.",
          owner: "Priya Shah",
          due: "Oct 6",
          mine: true,
          side: "them",
        },
        {
          text: "Send pilot pricing for 40 seats.",
          owner: "Ada Lovelace",
          due: "Oct 3",
          mine: false,
          side: "us",
        },
        {
          text: "Book a follow-up with their IT lead.",
          owner: null,
          due: null,
          mine: false,
          side: null,
        },
      ],
    },
    {
      kind: "concerns",
      lines: [
        { text: "They need SSO before a wider rollout.", label: null, by: null },
        { text: "Pricing looked high for a 40-seat team.", label: null, by: null },
      ],
    },
    {
      kind: "claims",
      lines: [{ text: "Their current tool costs $18 per seat.", label: null, by: "Priya Shah" }],
    },
    {
      kind: "quotes",
      lines: [
        { text: "The recap view is the thing I'd show my boss.", label: null, by: "Priya Shah" },
      ],
    },
  ],
};
