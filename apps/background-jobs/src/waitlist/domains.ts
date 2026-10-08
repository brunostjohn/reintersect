import type { ApproveDomainRequest, IdRequest } from "./schemas";
import { type Prisma, PrismaService } from "@reintersect/database";
import { isPublicEmailDomain, normalizeEmailDomain } from "@reintersect/effect/workspaceAccess";
import { Effect } from "effect";
import {
  DomainAlreadyApproved,
  InvalidEmailDomain,
  PublicEmailDomain,
  WaitlistNotFound,
} from "./errors";

const DOMAIN_SELECT = {
  id: true,
  domain: true,
  note: true,
  createdBy: true,
  createdAt: true,
} as const satisfies Prisma.ApprovedEmailDomainSelect;

type DomainRow = Prisma.ApprovedEmailDomainGetPayload<{ select: typeof DOMAIN_SELECT }>;

const withWaitingCount = Effect.fn("waitlist.domainWaitingCount")(function* (row: DomainRow) {
  const db = yield* PrismaService;

  const waitingCount = yield* db.waitlist.count({
    where: { accepted: false, email: { endsWith: `@${row.domain}` } },
  });

  return { ...row, waitingCount };
});

export const listApprovedDomains = Effect.gen(function* () {
  const db = yield* PrismaService;

  const rows = yield* db.approvedEmailDomain.findMany({
    orderBy: { domain: "asc" },
    select: DOMAIN_SELECT,
  });

  return yield* Effect.forEach(rows, withWaitingCount, { concurrency: 4 });
}).pipe(Effect.withSpan("waitlist.listApprovedDomains"));

interface ApproveDomainOptions extends ApproveDomainRequest {
  readonly caller: string;
}

export const approveDomain = Effect.fn("waitlist.approveDomain")(function* ({
  domain: input,
  note,
  caller,
}: ApproveDomainOptions) {
  const db = yield* PrismaService;

  const domain = yield* normalizeEmailDomain(input).pipe(
    Effect.catchTag(
      "NoSuchElementException",
      () => new InvalidEmailDomain({ message: "Enter a domain like acme.com." }),
    ),
    Effect.filterOrFail(
      (normalized) => !isPublicEmailDomain(normalized),
      (normalized) => new PublicEmailDomain({ message: `${normalized} is a public email domain.` }),
    ),
  );
  const row = yield* db.approvedEmailDomain
    .createMany({ data: [{ domain, note, createdBy: caller }], skipDuplicates: true })
    .pipe(
      Effect.filterOrFail(
        ({ count }) => count === 1,
        () => new DomainAlreadyApproved({ message: `${domain} is already approved.` }),
      ),
      Effect.zipRight(
        db.approvedEmailDomain.findUniqueOrThrow({ where: { domain }, select: DOMAIN_SELECT }),
      ),
    );

  return yield* withWaitingCount(row);
});

export const removeApprovedDomain = Effect.fn("waitlist.removeApprovedDomain")(function* ({
  id,
}: IdRequest) {
  const db = yield* PrismaService;

  const { count } = yield* db.approvedEmailDomain.deleteMany({ where: { id } });

  if (count === 0) return yield* new WaitlistNotFound({ message: "Approved domain not found." });

  return { removed: true as const };
});
