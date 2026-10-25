import type { EmailCallNoun, EmailSender, EmailWorkspace } from "#types";
import { Actions, Button, Heading, MetaLine, Quote, Text, TextLink, Workspace } from "#components";
import { guestCallTitle } from "#guestCall";
import { EmailShell } from "#shell";
import { EMAIL_LIGHT } from "#theme";

interface CallRsvpUrls {
  readonly going: string;
  readonly maybe: string;
  readonly declined: string;
}

interface CallInviteEmailProps {
  readonly url: string;
  readonly inviterName: string;
  readonly sender?: EmailSender;
  readonly workspace: EmailWorkspace;
  readonly startsAtLabel?: string;
  readonly durationMinutes?: number;
  readonly note?: string;
  readonly callTitle?: string;
  readonly rsvpUrls?: CallRsvpUrls;
  readonly googleCalendarUrl?: string;
  readonly noun: EmailCallNoun;
  readonly assetOrigin: string;
}

interface CallCancelledEmailProps {
  readonly inviterName: string;
  readonly sender?: EmailSender;
  readonly workspace: EmailWorkspace;
  readonly callTitle?: string;
  readonly startsAtLabel?: string;
  readonly noun: EmailCallNoun;
  readonly assetOrigin: string;
}

interface CallMovedEmailProps {
  readonly url: string;
  readonly moverName: string;
  readonly sender?: EmailSender;
  readonly workspace: EmailWorkspace;
  readonly callTitle?: string;
  readonly startsAtLabel: string;
  readonly previousStartsAtLabel: string;
  readonly durationMinutes?: number;
  readonly rsvpUrls?: CallRsvpUrls;
  readonly googleCalendarUrl?: string;
  readonly noun: EmailCallNoun;
  readonly assetOrigin: string;
}

const RSVP_CHOICES = [
  { key: "going", label: "I'm going" },
  { key: "maybe", label: "Maybe" },
  { key: "declined", label: "Can't make it" },
] as const;

const startsLine = (startsAtLabel: string, durationMinutes?: number) =>
  durationMinutes ? `${startsAtLabel} · ${durationMinutes} min` : startsAtLabel;

const ChoiceSeparator = () => (
  <span className="em-muted" style={{ color: EMAIL_LIGHT.muted }}>
    &nbsp;&nbsp;·&nbsp;&nbsp;
  </span>
);

interface RsvpChoicesProps {
  readonly inviterName: string;
  readonly rsvpUrls: CallRsvpUrls;
}

const RsvpChoices = ({ inviterName, rsvpUrls }: RsvpChoicesProps) => (
  <>
    <MetaLine>{`Let ${inviterName} know if you can make it`}</MetaLine>
    <Text>
      {RSVP_CHOICES.map(({ key, label }, index) => (
        <span key={key}>
          {index === 0 ? null : <ChoiceSeparator />}
          <TextLink href={rsvpUrls[key]}>{label}</TextLink>
        </span>
      ))}
    </Text>
  </>
);

export const createCallInviteEmail = (props: CallInviteEmailProps) => (
  <CallInviteEmail {...props} />
);

export const CallInviteEmail = ({
  url,
  inviterName,
  sender,
  workspace,
  startsAtLabel,
  durationMinutes,
  note,
  callTitle,
  rsvpUrls,
  googleCalendarUrl,
  noun,
  assetOrigin,
}: CallInviteEmailProps) => (
  <EmailShell
    assetOrigin={assetOrigin}
    sender={sender}
    preview={
      startsAtLabel
        ? `${inviterName} invited you to a ${noun} with ${workspace.name}.`
        : `${inviterName} invited you to a ${noun} with ${workspace.name}. It's live now.`
    }
    why={`You're getting this because ${inviterName} invited you to a ${noun} on Reintersect.`}
  >
    <Heading>
      {startsAtLabel
        ? `${inviterName} invited you to a ${noun}`
        : `${inviterName} invited you to a ${noun} happening now`}
    </Heading>
    <Heading level={2} spacing="tight">
      {guestCallTitle({ callTitle, workspaceName: workspace.name, noun })}
    </Heading>
    {startsAtLabel ? <MetaLine>{startsLine(startsAtLabel, durationMinutes)}</MetaLine> : null}
    <Workspace {...workspace} size="meta" spacing={note ? "block" : "section"} />
    {note ? (
      <Quote by={inviterName} spacing="section">
        {note}
      </Quote>
    ) : null}
    <Actions
      primary={<Button href={url}>{`Join the ${noun}`}</Button>}
      secondary={
        googleCalendarUrl ? <TextLink href={googleCalendarUrl}>Add to calendar</TextLink> : null
      }
    />
    {rsvpUrls ? <RsvpChoices inviterName={inviterName} rsvpUrls={rsvpUrls} /> : null}
    <MetaLine spacing="none">
      You don't need an account to join. The link is just for you, so keep it to yourself.
    </MetaLine>
  </EmailShell>
);

export const createCallMovedEmail = (props: CallMovedEmailProps) => <CallMovedEmail {...props} />;

export const CallMovedEmail = ({
  url,
  moverName,
  sender,
  workspace,
  callTitle,
  startsAtLabel,
  previousStartsAtLabel,
  durationMinutes,
  rsvpUrls,
  googleCalendarUrl,
  noun,
  assetOrigin,
}: CallMovedEmailProps) => (
  <EmailShell
    assetOrigin={assetOrigin}
    sender={sender}
    preview={`${moverName} moved the ${noun} to ${startsAtLabel}.`}
    why={`You're getting this because you're invited to this ${noun} on Reintersect.`}
  >
    <Heading>{`${moverName} moved the ${noun}`}</Heading>
    <Heading level={2} spacing="tight">
      {guestCallTitle({ callTitle, workspaceName: workspace.name, noun })}
    </Heading>
    <MetaLine spacing="none">{startsLine(startsAtLabel, durationMinutes)}</MetaLine>
    <MetaLine>{`It was ${previousStartsAtLabel}`}</MetaLine>
    <Workspace {...workspace} size="meta" spacing="section" />
    <Actions
      primary={<Button href={url}>{`Join the ${noun}`}</Button>}
      secondary={
        googleCalendarUrl ? <TextLink href={googleCalendarUrl}>Add to calendar</TextLink> : null
      }
    />
    {rsvpUrls ? <RsvpChoices inviterName={moverName} rsvpUrls={rsvpUrls} /> : null}
    <MetaLine spacing="none">
      You don't need an account to join. This link replaces the one in your first invite, and it's
      just for you.
    </MetaLine>
  </EmailShell>
);

export const createCallCancelledEmail = (props: CallCancelledEmailProps) => (
  <CallCancelledEmail {...props} />
);

export const CallCancelledEmail = ({
  inviterName,
  sender,
  workspace,
  callTitle,
  startsAtLabel,
  noun,
  assetOrigin,
}: CallCancelledEmailProps) => (
  <EmailShell
    assetOrigin={assetOrigin}
    sender={sender}
    preview={`${inviterName} cancelled a ${noun} with ${workspace.name}.`}
    why={`You're getting this because ${inviterName} had invited you to this ${noun} on Reintersect.`}
  >
    <Heading>{`This ${noun} was cancelled`}</Heading>
    <Heading level={2} spacing="tight">
      {guestCallTitle({ callTitle, workspaceName: workspace.name, noun })}
    </Heading>
    {startsAtLabel ? <MetaLine>{`It was set for ${startsAtLabel}`}</MetaLine> : null}
    <Workspace {...workspace} size="meta" />
    <Text spacing="none">
      {`${inviterName} cancelled the ${noun}. Your invite link no longer works, and there's nothing else you need to do.`}
    </Text>
  </EmailShell>
);
