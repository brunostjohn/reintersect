import type {
  ConnectViewAuthor,
  ConnectViewCircle,
  ConnectViewConversation,
  ConnectViewPeer,
} from "@reintersect/effect/schema/connectView";
import type {
  ConnectCardChip,
  ConnectCardFact,
  ConnectCardGlyph,
  ConnectCardImages,
  ConnectCardTile,
} from "./connectTypes";
import type { RecapCardFace } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, Match, Option, pipe } from "effect";
import { connectCircleLabel } from "$lib/connectOg";
import { personInitials } from "$lib/initials";
import { MARK_DOTS } from "$lib/markDots";
import { cardWorkspace, facehashFace } from "./facesCard";

const loadedImage = (images: ConnectCardImages, url: string | null) =>
  Option.flatMap(Option.fromNullable(url), (source) => Option.fromNullable(images.get(source)));

export const connectCardPeer = (peers: ReadonlyArray<ConnectViewPeer>) =>
  pipe(
    Array.findFirst(peers, ({ status }) => status !== "disconnected"),
    Option.orElse(() => Array.head(peers)),
  );

export const connectCardPeople = (authors: ReadonlyArray<ConnectViewAuthor>) =>
  pipe(
    Array.filter(authors, ({ kind }) => kind !== "agent"),
    Array.dedupeWith((left, right) => left.id === right.id),
    Array.take(MARK_DOTS.length),
  );

export type ConnectCardPerson = Pick<ConnectViewAuthor, "id" | "name" | "avatarUrl">;

export const connectCardFace =
  (images: ConnectCardImages) =>
  ({ id, name, avatarUrl }: ConnectCardPerson) =>
    Option.match(loadedImage(images, avatarUrl), {
      onSome: (src): RecapCardFace => ({ kind: "photo", key: id, src }),
      onNone: (): RecapCardFace => facehashFace({ key: id, initials: personInitials(name) }),
    });

export interface ConnectTileSource {
  readonly key: string;
  readonly name: string;
  readonly logoUrl: string | null;
  readonly badge: ConnectCardGlyph | null;
}

export const connectCardTile =
  (images: ConnectCardImages) =>
  ({ key, name, logoUrl, badge }: ConnectTileSource) =>
    ({
      key,
      badge,
      ...cardWorkspace({ name, logo: Option.getOrNull(loadedImage(images, logoUrl)) }),
    }) satisfies ConnectCardTile;

type HostSource = Pick<
  ConnectViewCircle,
  "hostOrganizationId" | "hostWorkspaceName" | "hostWorkspaceLogoUrl"
>;

export const hostTileSource = (host: HostSource) =>
  ({
    key: host.hostOrganizationId,
    name: host.hostWorkspaceName,
    logoUrl: host.hostWorkspaceLogoUrl,
    badge: null,
  }) satisfies ConnectTileSource;

export const peerTileSource = (peer: ConnectViewPeer) =>
  ({
    key: peer.id,
    name: peer.name,
    logoUrl: peer.avatarUrl,
    badge: peer.kind === "slack" ? "slack" : null,
  }) satisfies ConnectTileSource;

export const connectCircleHeader = (circle: ConnectViewCircle, images: ConnectCardImages) => ({
  tiles: [connectCardTile(images)(hostTileSource(circle))],
  label: connectCircleLabel(circle),
});

const authorChip = (author: ConnectViewAuthor) =>
  Match.value(author).pipe(
    Match.withReturnType<Option.Option<ConnectCardChip>>(),
    Match.when({ kind: "app" }, () =>
      Option.some({ label: m.circles_apps_app_chip(), glyph: null } satisfies ConnectCardChip),
    ),
    Match.when({ peerKind: "slack", workspaceName: Match.string }, ({ workspaceName }) =>
      Option.some({
        label: m.connect_authors_subtitle_slack({ workspace: workspaceName }),
        glyph: "slack",
      } satisfies ConnectCardChip),
    ),
    Match.when({ peerKind: "reintersect", workspaceName: Match.string }, ({ workspaceName }) =>
      Option.some({
        label: m.connect_authors_subtitle_reintersect({ workspace: workspaceName }),
        glyph: null,
      } satisfies ConnectCardChip),
    ),
    Match.orElse(({ workspaceName }) =>
      Option.map(Option.fromNullable(workspaceName), (label) => ({ label, glyph: null })),
    ),
  );

export const connectCardAuthor = (images: ConnectCardImages) => (author: ConnectViewAuthor) => ({
  face: connectCardFace(images)(author),
  name: author.name,
  chip: Option.getOrNull(authorChip(author)),
});

export const connectFact = (text: string) => ({ text, accent: false }) satisfies ConnectCardFact;

export interface CountFactOptions {
  readonly count: number;
  readonly format: (inputs: { readonly count: number }) => string;
}

export const countFact = ({ count, format }: CountFactOptions) =>
  Option.map(
    Option.liftPredicate(count, (total) => total > 0),
    (total) => connectFact(format({ count: total })),
  );

export const conversationFacts = ({
  replyCount,
  decision,
}: Pick<ConnectViewConversation, "replyCount" | "decision">) =>
  Array.getSomes([
    countFact({ count: replyCount, format: m.common_counts_replies }),
    Option.map(
      Option.fromNullable(decision),
      () => ({ text: m.common_labels_decided(), accent: true }) satisfies ConnectCardFact,
    ),
  ]);

export const archivedFact = ({ status }: Pick<ConnectViewCircle, "status">) =>
  Option.map(
    Option.liftPredicate(status, (current) => current === "disconnected" || current === "revoked"),
    () => connectFact(m.connect_og_archived()),
  );
