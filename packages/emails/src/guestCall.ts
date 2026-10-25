import type { EmailCallNoun } from "#types";

const CALL_NOUN_TITLES: Record<EmailCallNoun, string> = { meeting: "Meeting", call: "Call" };

interface GuestCallTitleOptions {
  readonly callTitle: string | undefined;
  readonly workspaceName: string;
  readonly noun: EmailCallNoun;
}

export const guestCallTitle = ({ callTitle, workspaceName, noun }: GuestCallTitleOptions) =>
  callTitle ?? `${CALL_NOUN_TITLES[noun]} with ${workspaceName}`;
