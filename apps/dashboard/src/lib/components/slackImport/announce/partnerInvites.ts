import type { PartnerChannel, PartnerSource } from "$lib/components/slackImport/partners/types";
import { Array, Option, pipe } from "effect";
import { isOffered, partnerChannels } from "$lib/components/slackImport/partners/partnerChannels";

export interface PreviewPart {
  readonly kind: "text" | "link";
  readonly text: string;
}

export interface AnnounceOutcomeLine {
  readonly channelId: string;
  readonly outcome: string;
}

const posted = ({ outcome }: AnnounceOutcomeLine) => outcome === "posted";

export const partnerInvites = (source: PartnerSource) =>
  Array.filter(partnerChannels(source), (entry) => isOffered(entry) && entry.connected);

export const inviteChannelIds = (
  invites: readonly PartnerChannel[],
  skipped: ReadonlySet<string>,
) =>
  Array.filterMap(invites, ({ id, invitePostedAt }) =>
    invitePostedAt === null && !skipped.has(id) ? Option.some(id) : Option.none(),
  );

export const previewParts = (message: string, link: string) =>
  pipe(
    message.split(link),
    Array.map((text): PreviewPart => ({ kind: "text", text })),
    Array.intersperse<PreviewPart>({ kind: "link", text: link }),
    Array.filter(({ text }) => text.length > 0),
  );

export const strandedInviteFailures = (
  results: readonly AnnounceOutcomeLine[],
  partnerLabels: ReadonlyMap<string, string>,
) =>
  Array.some(results, posted)
    ? Array.filterMap(results, (line) =>
        Option.filter(Option.fromNullable(partnerLabels.get(line.channelId)), () => !posted(line)),
      )
    : [];
