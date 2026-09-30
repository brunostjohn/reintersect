import { Headers as EffectHeaders, HttpClient } from "@effect/platform";
import { invalidateWorkspacePublicPages } from "@reintersect/background-jobs";
import { PrismaService } from "@reintersect/database";
import { isRasterImageMimeType } from "@reintersect/effect/imageVariants";
import { uploadOrgImageBytes } from "@reintersect/effect/services";
import { Duration, Effect, Option } from "effect";
import { scheduleImageTransform } from "#imageTransforms";

export const DOMAIN_LOGO_TIMEOUT = Duration.seconds(3);
export const MIN_DOMAIN_LOGO_BYTES = 1024;

const DOMAIN_LOGO_ORIGIN = "https://www.google.com/s2/favicons";
const DOMAIN_LOGO_SIZE = 128;
const DOMAIN_LOGO_MAX_REDIRECTS = 3;

interface DomainLogo {
  readonly bytes: Uint8Array;
  readonly contentType: string;
}

const skipDomainLogo = (domain: string, reason: string) =>
  Effect.logDebug("Skipped the domain logo", { domain, reason }).pipe(
    Effect.as(Option.none<DomainLogo>()),
  );

export const fetchDomainLogo = Effect.fn("workspaceDomains.fetchDomainLogo")(
  function* (domain: string) {
    const client = (yield* HttpClient.HttpClient).pipe(
      HttpClient.followRedirects(DOMAIN_LOGO_MAX_REDIRECTS),
    );

    const response = yield* client.get(
      `${DOMAIN_LOGO_ORIGIN}?domain=${encodeURIComponent(domain)}&sz=${DOMAIN_LOGO_SIZE}`,
    );

    if (response.status < 200 || response.status > 299) {
      return yield* skipDomainLogo(domain, `upstream status ${response.status}`);
    }

    const contentType = EffectHeaders.get(response.headers, "content-type").pipe(
      Option.getOrElse(() => ""),
    );

    if (!isRasterImageMimeType(contentType)) {
      return yield* skipDomainLogo(domain, "upstream did not answer with a raster image");
    }

    const bytes = new Uint8Array(yield* response.arrayBuffer);

    if (bytes.byteLength < MIN_DOMAIN_LOGO_BYTES) {
      return yield* skipDomainLogo(domain, "upstream answered with the generic placeholder");
    }

    return Option.some({ bytes, contentType } satisfies DomainLogo);
  },
  (effect, domain) =>
    effect.pipe(
      Effect.timeout(DOMAIN_LOGO_TIMEOUT),
      Effect.catchAllCause((cause) =>
        Effect.logDebug("Failed to fetch the domain logo", { cause, domain }).pipe(
          Effect.as(Option.none<DomainLogo>()),
        ),
      ),
    ),
);

interface ApplyDomainLogoOptions {
  readonly organizationId: string;
  readonly domain: string;
}

export const applyDomainLogo = Effect.fn(
  function* ({ domain, organizationId }: ApplyDomainLogoOptions) {
    const db = yield* PrismaService;

    const organization = yield* db.organization
      .findUnique({ where: { id: organizationId }, select: { logo: true } })
      .pipe(Effect.andThen(Option.fromNullable));

    if (Option.isSome(Option.fromNullable(organization.logo))) return;

    const logo = yield* fetchDomainLogo(domain);

    yield* Option.match(logo, {
      onNone: () => Effect.void,
      onSome: ({ bytes, contentType }) =>
        uploadOrgImageBytes({ bytes, contentType, orgId: organizationId }).pipe(
          Effect.tap((key) =>
            db.organization.update({
              where: { id: organizationId },
              data: { logo: key, imageTransformedAt: null },
            }),
          ),
          Effect.flatMap((key) => scheduleImageTransform({ _tag: "org", id: organizationId }, key)),
          Effect.tap(() => invalidateWorkspacePublicPages(organizationId)),
        ),
    });
  },
  (effect, { domain, organizationId }) =>
    effect.pipe(
      Effect.catchAllCause((cause) =>
        Effect.logWarning("Failed to apply the domain logo", { cause, domain, organizationId }),
      ),
      Effect.withSpan("workspaceDomains.applyDomainLogo", { attributes: { domain } }),
    ),
);
