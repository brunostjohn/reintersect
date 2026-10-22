import type { Prisma } from "@reintersect/database";
import type { WaitlistEvent } from "@reintersect/effect/workspaceAccess";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { PrismaService } from "@reintersect/database";
import { normalizeEmailDomain } from "@reintersect/effect/workspaceAccess";
import { Array, Config, Effect, Match, Option, pipe, Redacted, Schema, String } from "effect";
import { PostWaitlistStreamEventDefinition } from "#jobDefinitions/postWaitlistStreamEvent";
import { implementJob, withExternalServiceResilience } from "#lib/jobs/index";

const WAITLIST_STREAM_URL = Config.option(Config.redacted("WAITLIST_STREAM_URL"));

const STREAM_PERSONA_NAME = "Waitlist";

const TITLE_MAX_LENGTH = 300;

const MARKDOWN_METACHARACTERS = /[\\`*_~[\]()<>#|!]/gu;

const AUTOLINK_EMAIL =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/u;

const JOINED_FROM = { landing: "the website", app: "the app" } as const;

const WAITLIST_SELECT = {
  id: true,
  email: true,
  name: true,
  acceptedAt: true,
  approvedBy: true,
  youreInSentAt: true,
  user: { select: { name: true } },
  inviteCode: { select: { code: true, organization: { select: { name: true } } } },
} satisfies Prisma.WaitlistSelect;

type WaitlistRow = Prisma.WaitlistGetPayload<{ select: typeof WAITLIST_SELECT }>;

type WaitlistApproval = Extract<WaitlistEvent, { readonly _tag: "approved" }>;

class WaitlistStreamDeliveryError extends Schema.TaggedError<WaitlistStreamDeliveryError>()(
  "WaitlistStreamDeliveryError",
  { status: Schema.optional(Schema.Number), retryable: Schema.Boolean },
) {}

const StreamRejection = Schema.Struct({ error: Schema.String });

const presentText = (value: string | null | undefined) =>
  pipe(Option.fromNullable(value), Option.map(String.trim), Option.filter(String.isNonEmpty));

const firstPresent = (...values: ReadonlyArray<string | null | undefined>) =>
  Option.firstSomeOf(Array.map(values, presentText));

const escapeMarkdown = (text: string) => text.replace(MARKDOWN_METACHARACTERS, "\\$&");

const bold = (text: string) => `**${escapeMarkdown(text)}**`;

const emailText = (email: string) =>
  AUTOLINK_EMAIL.test(email) ? `<${email}>` : escapeMarkdown(email);

const timestampKey = (at: Date | null) =>
  Option.map(Option.fromNullable(at), (date) => `${date.getTime()}`);

const approvalLine = (approval: WaitlistApproval, waitlist: WaitlistRow) =>
  Match.value(approval.via).pipe(
    Match.when("invite_code", () =>
      Option.match(firstPresent(approval.code, waitlist.inviteCode?.code), {
        onNone: () => "Let in with an invite code.",
        onSome: (code) => `Let in with code ${bold(code)}.`,
      }),
    ),
    Match.when("referral", () =>
      Option.match(
        firstPresent(approval.referringWorkspaceName, waitlist.inviteCode?.organization?.name),
        {
          onNone: () => "Let in with a referral.",
          onSome: (workspace) => `Let in with a referral from ${bold(workspace)}.`,
        },
      ),
    ),
    Match.when("retool", () =>
      Option.match(firstPresent(approval.approvedBy, waitlist.approvedBy), {
        onNone: () => "Let in by the Reintersect team.",
        onSome: (approver) => `Let in by ${emailText(approver)}.`,
      }),
    ),
    Match.when("email_domain", () =>
      Option.match(normalizeEmailDomain(waitlist.email), {
        onNone: () => "Let in: their email domain is pre-approved.",
        onSome: (domain) => `Let in: ${escapeMarkdown(domain)} is pre-approved.`,
      }),
    ),
    Match.when("open_signup", () => "Let in while the waitlist was off."),
    Match.when("connect", () => "Let in through Connect."),
    Match.when("public_link", () => "Let in through a public link."),
    Match.when("grandfathered", () => "Let in as an existing workspace owner."),
    Match.when("legacy", () => "Let in from the earlier waitlist."),
    Match.exhaustive,
  );

interface StreamMessageOptions {
  readonly waitlist: WaitlistRow;
  readonly event: WaitlistEvent;
  readonly workspaceName: Option.Option<string>;
}

const streamMessage = ({ waitlist, event, workspaceName }: StreamMessageOptions) => {
  const name = firstPresent(waitlist.name, waitlist.user?.name);
  const who = Option.getOrElse(name, () => waitlist.email);
  const person = Option.match(name, {
    onNone: () => emailText(waitlist.email),
    onSome: (present) => `${bold(present)} (${emailText(waitlist.email)})`,
  });

  return Match.valueTags(event, {
    joined: ({ via }) => ({
      title: `${who} joined the waitlist`,
      body: `${person} joined the waitlist from ${JOINED_FROM[via]}.`,
      discriminator: "1",
    }),
    account_created: () => ({
      title: who,
      body: Option.match(firstPresent(waitlist.user?.name, waitlist.name), {
        onNone: () => "Created an account.",
        onSome: (accountName) => `Created an account as ${bold(accountName)}.`,
      }),
      discriminator: "1",
    }),
    approved: (approval) => ({
      title: who,
      body: approvalLine(approval, waitlist),
      discriminator: Option.getOrElse(timestampKey(waitlist.acceptedAt), () => approval.via),
    }),
    youre_in_sent: () => ({
      title: who,
      body: `Sent the "You're in" email.`,
      discriminator: Option.getOrElse(timestampKey(waitlist.youreInSentAt), () => "1"),
    }),
    workspace_created: ({ organizationId }) => ({
      title: who,
      body: Option.match(workspaceName, {
        onNone: () => "Created a workspace.",
        onSome: (workspace) => `Created the workspace ${bold(workspace)}.`,
      }),
      discriminator: organizationId,
    }),
  });
};

interface PostStreamEventOptions {
  readonly url: Redacted.Redacted;
  readonly body: unknown;
  readonly waitlistId: string;
  readonly event: WaitlistEvent["_tag"];
}

const postStreamEvent = Effect.fn("PostWaitlistStreamEventJob.post")(function* ({
  url,
  body,
  waitlistId,
  event,
}: PostStreamEventOptions) {
  const client = (yield* HttpClient.HttpClient).pipe(HttpClient.withTracerDisabledWhen(() => true));

  const context = { waitlistId, event };
  const response = yield* client
    .execute(
      HttpClientRequest.post(Redacted.value(url)).pipe(HttpClientRequest.bodyUnsafeJson(body)),
    )
    .pipe(
      Effect.catchTags({
        RequestError: ({ reason }) =>
          Effect.fail(new WaitlistStreamDeliveryError({ retryable: reason === "Transport" })),
        ResponseError: ({ response: { status } }) =>
          Effect.fail(new WaitlistStreamDeliveryError({ status, retryable: false })),
      }),
      Effect.filterOrFail(
        ({ status }) => status < 500 && status !== 429,
        ({ status }) => new WaitlistStreamDeliveryError({ status, retryable: true }),
      ),
      withExternalServiceResilience("Failed to post a waitlist stream event", context),
    );

  if (response.status < 400) {
    return yield* Effect.logDebug("Posted a waitlist stream event", context);
  }

  const rejection = yield* HttpClientResponse.schemaBodyJson(StreamRejection)(response).pipe(
    Effect.option,
  );

  yield* Effect.logWarning("The waitlist stream rejected an event", {
    ...context,
    status: response.status,
    error: Option.getOrNull(Option.map(rejection, ({ error }) => error)),
  });
});

export const PostWaitlistStreamEvent = implementJob(PostWaitlistStreamEventDefinition, {
  run: Effect.fn("PostWaitlistStreamEventJob.run")(function* ({ waitlistId, event }) {
    const db = yield* PrismaService;

    const context = { waitlistId, event: event._tag };
    const streamUrl = yield* Effect.orDie(WAITLIST_STREAM_URL);

    if (Option.isNone(streamUrl)) {
      return yield* Effect.logDebug(
        "Skipped a waitlist stream event because WAITLIST_STREAM_URL is not set",
        context,
      );
    }

    const waitlist = yield* db.waitlist
      .findUnique({ where: { id: waitlistId }, select: WAITLIST_SELECT })
      .pipe(Effect.map(Option.fromNullable));

    if (Option.isNone(waitlist)) {
      return yield* Effect.logDebug(
        "Skipped a waitlist stream event because the waitlist row is gone",
        context,
      );
    }

    const workspaceName = yield* Match.value(event).pipe(
      Match.tag("workspace_created", ({ organizationId }) =>
        db.organization
          .findUnique({ where: { id: organizationId }, select: { name: true } })
          .pipe(Effect.map((organization) => presentText(organization?.name))),
      ),
      Match.orElse(() => Effect.succeedNone),
    );
    const message = streamMessage({ waitlist: waitlist.value, event, workspaceName });

    yield* postStreamEvent({
      url: streamUrl.value,
      waitlistId,
      event: event._tag,
      body: {
        thread_key: `waitlist:${waitlistId}`,
        title: message.title.slice(0, TITLE_MAX_LENGTH),
        body: message.body,
        name: STREAM_PERSONA_NAME,
        idempotency_key: `waitlist:${waitlistId}:${event._tag}:${message.discriminator}`,
      },
    });
  }),
});
