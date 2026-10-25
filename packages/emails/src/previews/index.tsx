import type { ReactElement } from "react";
import { CallCancelledPreview } from "./CallCancelled";
import { CallInvitePreview } from "./CallInvite";
import { CallInviteLivePreview } from "./CallInviteLive";
import { CallMovedPreview } from "./CallMoved";
import { CallRecapPreview } from "./CallRecap";
import { CallReminderPreview } from "./CallReminder";
import { LoginCodePreview } from "./LoginCode";
import { MagicLinkPreview } from "./MagicLink";
import { NewOrgAdminPreview } from "./NewOrgAdmin";
import { OrgInvitePreview } from "./OrgInvite";
import { OrgInviteWithoutLogoPreview } from "./OrgInviteWithoutLogo";
import { YoureInPreview } from "./YoureIn";

export interface EmailPreview {
  readonly name: string;
  readonly subject: string;
  readonly render: (assetOrigin: string) => ReactElement;
}

export const EMAIL_PREVIEWS: readonly EmailPreview[] = [
  {
    name: "MagicLink",
    subject: "Your login link for Reintersect.",
    render: (assetOrigin) => <MagicLinkPreview assetOrigin={assetOrigin} />,
  },
  {
    name: "LoginCode",
    subject: "Your login code for Reintersect is 482913.",
    render: (assetOrigin) => <LoginCodePreview assetOrigin={assetOrigin} />,
  },
  {
    name: "OrgInvite",
    subject: "Ada Lovelace has invited you to join Acme on Reintersect.",
    render: (assetOrigin) => <OrgInvitePreview assetOrigin={assetOrigin} />,
  },
  {
    name: "OrgInviteWithoutLogo",
    subject: "Ada Lovelace has invited you to join Northwind on Reintersect.",
    render: (assetOrigin) => <OrgInviteWithoutLogoPreview assetOrigin={assetOrigin} />,
  },
  {
    name: "YoureIn",
    subject: "You're in on Reintersect",
    render: (assetOrigin) => <YoureInPreview assetOrigin={assetOrigin} />,
  },
  {
    name: "NewOrgAdmin",
    subject: "You're now an admin of Northwind",
    render: (assetOrigin) => <NewOrgAdminPreview assetOrigin={assetOrigin} />,
  },
  {
    name: "CallInvite",
    subject: "Ada Lovelace invited you to a meeting: Onboarding walkthrough",
    render: (assetOrigin) => <CallInvitePreview assetOrigin={assetOrigin} />,
  },
  {
    name: "CallInviteLive",
    subject: "Ada Lovelace invited you to a meeting happening now",
    render: (assetOrigin) => <CallInviteLivePreview assetOrigin={assetOrigin} />,
  },
  {
    name: "CallMoved",
    subject: "Moved: Onboarding walkthrough",
    render: (assetOrigin) => <CallMovedPreview assetOrigin={assetOrigin} />,
  },
  {
    name: "CallCancelled",
    subject: "Cancelled: Onboarding walkthrough",
    render: (assetOrigin) => <CallCancelledPreview assetOrigin={assetOrigin} />,
  },
  {
    name: "CallReminder",
    subject: "Starting in 10 minutes: your meeting with Acme",
    render: (assetOrigin) => <CallReminderPreview assetOrigin={assetOrigin} />,
  },
  {
    name: "CallRecap",
    subject: "Your recap from Pilot kickoff",
    render: (assetOrigin) => <CallRecapPreview assetOrigin={assetOrigin} />,
  },
];
