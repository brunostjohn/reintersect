import { m } from "@reintersect/copy/messages";

export const ANNOUNCE_CTA = m.chat_import_announce_cta();

interface DefaultAnnouncementOptions {
  readonly invitedCount: number;
  readonly emailDomain: string | null;
}

export const defaultAnnouncement = ({ invitedCount, emailDomain }: DefaultAnnouncementOptions) => {
  if (emailDomain === null) {
    return invitedCount > 0
      ? m.chat_import_announcement_with_invites()
      : m.chat_import_announcement();
  }

  return invitedCount > 0
    ? m.chat_import_announcement_domain_with_invites({ domain: emailDomain })
    : m.chat_import_announcement_domain({ domain: emailDomain });
};
