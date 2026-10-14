// i18n-ignore-file: provider and brand names used as data
import type { CardSource, RowContext } from "$lib/components/circleChat/rowSources";
import type { ChatAuthor } from "$lib/components/circleChat/types";
import type { ActorSource } from "$lib/identity/actorIdentity";
import type { FilePlace } from "./filesModel";
import { linkHostname } from "@reintersect/effect/links";
import { connectorResourceDetailsOf } from "@reintersect/effect/schema";
import { Array, Option, Order, pipe, String } from "effect";
import { chatAuthor, conversationTitle } from "$lib/components/circleChat/rowLabels";
import { API_URL } from "$lib/constants";

export const LINK_BRANDS = ["github", "linear", "figma", "youtube", "x", "web"] as const;

export type LinkBrand = (typeof LINK_BRANDS)[number];

interface ContextSource {
  readonly externalRef: string;
  readonly line?: string | null;
}

interface HostSource {
  readonly id: string;
  readonly createdAt: number;
  readonly authorId: string;
  readonly author?: ActorSource | null | undefined;
  readonly referenceContexts?: ReadonlyArray<ContextSource> | undefined;
}

interface ConversationSource extends HostSource {
  readonly card?: Pick<CardSource, "titleText" | "titleSource"> | null | undefined;
}

export interface LinkShareSource {
  readonly id: string;
  readonly externalRef: string;
  readonly createdAt: number;
  readonly replyId: string | null;
  readonly postId: string | null;
  readonly reply?: HostSource | null | undefined;
  readonly post?: ConversationSource | null | undefined;
}

export interface LinkResourceSource {
  readonly provider: string;
  readonly url: string;
  readonly title: string;
  readonly details: unknown;
  readonly occurrences?: ReadonlyArray<LinkShareSource> | undefined;
}

export interface LinkRowSource extends LinkShareSource {
  readonly resource?: LinkResourceSource | null | undefined;
}

export interface LinkFavicon {
  readonly src: string;
  readonly srcset: string;
}

export interface LinkShare {
  readonly id: string;
  readonly messageId: string | null;
  readonly sharedBy: ChatAuthor;
  readonly sharedAt: number;
  readonly place: FilePlace | null;
  readonly why: string | null;
}

export interface LinkTarget {
  readonly externalRef: string;
  readonly url: string;
  readonly title: string;
  readonly site: string;
  readonly brand: LinkBrand;
  readonly favicon: LinkFavicon | null;
}

export interface LinkItem extends LinkTarget, LinkShare {
  readonly shares: Array.NonEmptyReadonlyArray<LinkShare>;
}

const BRAND_HOSTS: ReadonlyArray<readonly [LinkBrand, ReadonlyArray<string>]> = [
  ["github", ["github.com"]],
  ["linear", ["linear.app"]],
  ["figma", ["figma.com"]],
  ["youtube", ["youtube.com", "youtu.be", "youtube-nocookie.com"]],
  ["x", ["x.com", "twitter.com"]],
];

const PROVIDER_SITES: Readonly<Record<string, string>> = {
  Github: "GitHub",
  Linear: "Linear",
  Granola: "Granola",
};

const FAVICON_SIZES = [32, 64] as const;

const onHost = (host: string, domain: string) => host === domain || host.endsWith(`.${domain}`);

export const linkBrand = ({ provider, url }: Pick<LinkResourceSource, "provider" | "url">) => {
  if (provider === "Github") return "github";
  if (provider === "Linear") return "linear";

  const host = linkHostname(url).toLowerCase();

  return pipe(
    Array.findFirst(BRAND_HOSTS, ([, domains]) =>
      Array.some(domains, (domain) => onHost(host, domain)),
    ),
    Option.map(([brand]): LinkBrand => brand),
    Option.getOrElse((): LinkBrand => "web"),
  );
};

const webDetails = (details: unknown) =>
  Option.flatMap(connectorResourceDetailsOf(details), (decoded) =>
    decoded._tag === "web" ? Option.some(decoded) : Option.none(),
  );

const faviconUrl = (faviconId: string, iconKey: string, size: number) =>
  `${API_URL}/link/favicon/${encodeURIComponent(faviconId)}/${encodeURIComponent(iconKey)}?w=${size}&f=webp`;

const linkFavicon = (details: unknown) =>
  pipe(
    webDetails(details),
    Option.flatMap(({ favicon }) => Option.fromNullable(favicon)),
    Option.map(
      ({ id, key }): LinkFavicon => ({
        src: faviconUrl(id, key, FAVICON_SIZES[0]),
        srcset: `${faviconUrl(id, key, FAVICON_SIZES[0])} 1x, ${faviconUrl(id, key, FAVICON_SIZES[1])} 2x`,
      }),
    ),
    Option.getOrNull,
  );

const nonEmpty = (value: string | null | undefined) =>
  pipe(Option.fromNullable(value), Option.map(String.trim), Option.filter(String.isNonEmpty));

const linkSite = ({ details, provider, url }: LinkResourceSource) =>
  pipe(
    Option.fromNullable(PROVIDER_SITES[provider]),
    Option.orElse(() => Option.flatMap(webDetails(details), ({ siteName }) => nonEmpty(siteName))),
    Option.getOrElse(() => linkHostname(url)),
  );

const linkTitle = ({ title, url }: LinkResourceSource) =>
  Option.getOrElse(nonEmpty(title), () => url.replace(/^https?:\/\//u, ""));

const linkTarget = (externalRef: string, resource: LinkResourceSource): LinkTarget => ({
  externalRef,
  url: resource.url,
  title: linkTitle(resource),
  site: linkSite(resource),
  brand: linkBrand(resource),
  favicon: linkFavicon(resource.details),
});

const whyOf = (contexts: ReadonlyArray<ContextSource> | undefined, externalRef: string) =>
  pipe(
    Array.findFirst(contexts ?? [], (context) =>
      context.externalRef === externalRef ? nonEmpty(context.line) : Option.none(),
    ),
    Option.getOrNull,
  );

const sharePlace = ({ postId, post, replyId }: LinkShareSource): FilePlace | null => {
  if (postId !== null && post != null) {
    return {
      kind: "conversation",
      postId,
      title: pipe(
        Option.fromNullable(post.card),
        Option.map(({ titleText }) => conversationTitle(titleText)),
        Option.getOrNull,
      ),
      titleSource: post.card?.titleSource ?? "machine",
    };
  }

  return replyId === null ? null : { kind: "chat", messageId: replyId };
};

export const linkShare = (row: LinkShareSource, viewerId: string): LinkShare => {
  const host = row.reply ?? row.post;

  return {
    id: row.id,
    messageId: row.replyId,
    sharedBy: chatAuthor({ actor: host?.author, fallbackId: host?.authorId ?? row.id, viewerId }),
    sharedAt: host?.createdAt ?? row.createdAt,
    place: sharePlace(row),
    why: whyOf(host?.referenceContexts, row.externalRef),
  };
};

const byNewest = Order.reverse(Order.mapInput(Order.number, ({ sharedAt }: LinkShare) => sharedAt));

export const linkItem = (row: LinkRowSource, { viewerId }: RowContext) =>
  Option.map(Option.fromNullable(row.resource), (resource): LinkItem => {
    const share = linkShare(row, viewerId);
    const siblings = Array.map(resource.occurrences ?? [], (sibling) =>
      linkShare(sibling, viewerId),
    );

    return {
      ...linkTarget(row.externalRef, resource),
      ...share,
      shares: Array.sort(
        Array.dedupeWith(Array.prepend(siblings, share), (a, b) => a.id === b.id),
        byNewest,
      ),
    };
  });
