import type { HttpBody } from "@effect/platform";
import type { WaitlistEvent } from "@reintersect/effect/workspaceAccess";
import { HttpClient, type HttpClientRequest, HttpClientResponse } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import {
  Cause,
  ConfigProvider,
  Duration,
  Effect,
  Exit,
  Fiber,
  Layer,
  Logger,
  Option,
  TestClock,
} from "effect";
import { PostWaitlistStreamEvent } from "#jobs/postWaitlistStreamEvent";

const STREAM_URL = "https://api.reintersect.test/hooks/stream_1/secret-token";

const ACCEPTED_AT = new Date("2026-10-07T10:00:00.000Z");

const SENT_AT = new Date("2026-10-07T11:00:00.000Z");

const WAITLIST_ROW = {
  id: "wl_1",
  email: "ana@acme.com",
  name: "Ana Ruiz" as string | null,
  acceptedAt: ACCEPTED_AT as Date | null,
  approvedBy: null as string | null,
  youreInSentAt: SENT_AT,
  user: { name: "Ana Ruiz" } as { name: string } | null,
  inviteCode: null as { code: string; organization: { name: string } | null } | null,
};

type WaitlistRow = typeof WAITLIST_ROW;

interface StreamTestOptions {
  readonly row?: WaitlistRow | null;
  readonly statuses?: ReadonlyArray<number>;
  readonly sent: Array<HttpClientRequest.HttpClientRequest>;
}

const streamTestLayer = ({ row = WAITLIST_ROW, statuses = [], sent }: StreamTestOptions) => {
  const pending = [...statuses];
  const prisma = Layer.succeed(PrismaService, {
    waitlist: { findUnique: () => Effect.succeed(row) },
    organization: { findUnique: () => Effect.succeed({ name: "Acme" }) },
  } as never);
  const client = Layer.succeed(
    HttpClient.HttpClient,
    HttpClient.make((request) => {
      const status = pending.shift() ?? 200;
      const body =
        status < 400
          ? { ok: true, conversation_id: "conv_1", url: "https://app.test/c/1", created: true }
          : { ok: false, error: "stream_revoked", message: "The stream was revoked." };

      sent.push(request);

      return Effect.succeed(
        HttpClientResponse.fromWeb(
          request,
          new Response(JSON.stringify(body), {
            status,
            headers: { "content-type": "application/json" },
          }),
        ),
      );
    }),
  );

  return Layer.mergeAll(prisma, client);
};

const withStreamUrl = Effect.withConfigProvider(
  ConfigProvider.fromMap(new Map([["WAITLIST_STREAM_URL", STREAM_URL]])),
);

const sentJson = (request: HttpClientRequest.HttpClientRequest) =>
  JSON.parse(new TextDecoder().decode((request.body as HttpBody.Uint8Array).body));

const postEvent = (event: WaitlistEvent, options: StreamTestOptions) =>
  PostWaitlistStreamEvent.run({ waitlistId: "wl_1", event }, Option.none()).pipe(
    Effect.provide(streamTestLayer(options)),
    withStreamUrl,
  );

describe("PostWaitlistStreamEvent", () => {
  it.effect.each([
    {
      label: "an app sign-up with the person's name as the title",
      event: { _tag: "joined", via: "app" } as const,
      row: WAITLIST_ROW,
      expected: {
        title: "Ana Ruiz joined the waitlist",
        body: "**Ana Ruiz** (<ana@acme.com>) joined the waitlist from the app.",
        idempotency_key: "waitlist:wl_1:joined:1",
      },
    },
    {
      label: "a website sign-up titled by email",
      event: { _tag: "joined", via: "landing" } as const,
      row: { ...WAITLIST_ROW, name: null, user: null },
      expected: {
        title: "ana@acme.com joined the waitlist",
        body: "<ana@acme.com> joined the waitlist from the website.",
        idempotency_key: "waitlist:wl_1:joined:1",
      },
    },
    {
      label: "an account created for a waiting row",
      event: { _tag: "account_created" } as const,
      row: WAITLIST_ROW,
      expected: {
        title: "Ana Ruiz",
        body: "Created an account as **Ana Ruiz**.",
        idempotency_key: "waitlist:wl_1:account_created:1",
      },
    },
    {
      label: "an approval with an invite code",
      event: { _tag: "approved", via: "invite_code", code: "K7QF2MXP" } as const,
      row: WAITLIST_ROW,
      expected: {
        title: "Ana Ruiz",
        body: "Let in with code **K7QF2MXP**.",
        idempotency_key: `waitlist:wl_1:approved:${ACCEPTED_AT.getTime()}`,
      },
    },
    {
      label: "an approval whose code comes from the row",
      event: { _tag: "approved", via: "invite_code" } as const,
      row: { ...WAITLIST_ROW, inviteCode: { code: "ZZ9P4QRS", organization: null } },
      expected: {
        title: "Ana Ruiz",
        body: "Let in with code **ZZ9P4QRS**.",
        idempotency_key: `waitlist:wl_1:approved:${ACCEPTED_AT.getTime()}`,
      },
    },
    {
      label: "an approval through a referral",
      event: { _tag: "approved", via: "referral", referringWorkspaceName: "Acme" } as const,
      row: WAITLIST_ROW,
      expected: {
        title: "Ana Ruiz",
        body: "Let in with a referral from **Acme**.",
        idempotency_key: `waitlist:wl_1:approved:${ACCEPTED_AT.getTime()}`,
      },
    },
    {
      label: "an approval from Retool",
      event: { _tag: "approved", via: "retool", approvedBy: "bruno@reintersect.com" } as const,
      row: WAITLIST_ROW,
      expected: {
        title: "Ana Ruiz",
        body: "Let in by <bruno@reintersect.com>.",
        idempotency_key: `waitlist:wl_1:approved:${ACCEPTED_AT.getTime()}`,
      },
    },
    {
      label: "a Retool approval for a nameless row titled by email",
      event: { _tag: "approved", via: "retool", approvedBy: "bruno@reintersect.com" } as const,
      row: { ...WAITLIST_ROW, name: null, user: null },
      expected: {
        title: "ana@acme.com",
        body: "Let in by <bruno@reintersect.com>.",
        idempotency_key: `waitlist:wl_1:approved:${ACCEPTED_AT.getTime()}`,
      },
    },
    {
      label: "a Retool approval by a caller that is not an email",
      event: { _tag: "approved", via: "retool", approvedBy: "ops <team>*" } as const,
      row: WAITLIST_ROW,
      expected: {
        title: "Ana Ruiz",
        body: "Let in by ops \\<team\\>\\*.",
        idempotency_key: `waitlist:wl_1:approved:${ACCEPTED_AT.getTime()}`,
      },
    },
    {
      label: "an approval through a pre-approved email domain",
      event: { _tag: "approved", via: "email_domain" } as const,
      row: WAITLIST_ROW,
      expected: {
        title: "Ana Ruiz",
        body: "Let in: acme.com is pre-approved.",
        idempotency_key: `waitlist:wl_1:approved:${ACCEPTED_AT.getTime()}`,
      },
    },
    {
      label: "an approval while the waitlist was off",
      event: { _tag: "approved", via: "open_signup" } as const,
      row: WAITLIST_ROW,
      expected: {
        title: "Ana Ruiz",
        body: "Let in while the waitlist was off.",
        idempotency_key: `waitlist:wl_1:approved:${ACCEPTED_AT.getTime()}`,
      },
    },
    {
      label: "an approval through Connect",
      event: { _tag: "approved", via: "connect" } as const,
      row: { ...WAITLIST_ROW, acceptedAt: null },
      expected: {
        title: "Ana Ruiz",
        body: "Let in through Connect.",
        idempotency_key: "waitlist:wl_1:approved:connect",
      },
    },
    {
      label: "a sent You're in email",
      event: { _tag: "youre_in_sent" } as const,
      row: WAITLIST_ROW,
      expected: {
        title: "Ana Ruiz",
        body: `Sent the "You're in" email.`,
        idempotency_key: `waitlist:wl_1:youre_in_sent:${SENT_AT.getTime()}`,
      },
    },
    {
      label: "a created workspace",
      event: { _tag: "workspace_created", organizationId: "org_1" } as const,
      row: WAITLIST_ROW,
      expected: {
        title: "Ana Ruiz",
        body: "Created the workspace **Acme**.",
        idempotency_key: "waitlist:wl_1:workspace_created:org_1",
      },
    },
  ])("posts $label", ({ event, row, expected }) => {
    const sent: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      yield* postEvent(event, { row, sent });

      expect(sent.map(({ method, url }) => ({ method, url }))).toStrictEqual([
        { method: "POST", url: STREAM_URL },
      ]);
      expect(sent.map(sentJson)).toStrictEqual([
        { thread_key: "waitlist:wl_1", name: "Waitlist", ...expected },
      ]);
    });
  });

  it.effect("escapes Markdown in names", () => {
    const sent: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      yield* postEvent(
        { _tag: "joined", via: "app" },
        { row: { ...WAITLIST_ROW, name: "Ana *Ruiz* [x](y)" }, sent },
      );

      expect(sent.map(sentJson)).toMatchObject([
        {
          title: "Ana *Ruiz* [x](y) joined the waitlist",
          body: "**Ana \\*Ruiz\\* \\[x\\]\\(y\\)** (<ana@acme.com>) joined the waitlist from the app.",
        },
      ]);
    });
  });

  it.effect("sends nothing when WAITLIST_STREAM_URL is not set", () => {
    const sent: Array<HttpClientRequest.HttpClientRequest> = [];

    return PostWaitlistStreamEvent.run(
      { waitlistId: "wl_1", event: { _tag: "joined", via: "landing" } },
      Option.none(),
    ).pipe(
      Effect.provide(streamTestLayer({ sent })),
      Effect.withConfigProvider(ConfigProvider.fromMap(new Map())),
      Effect.tap(() => expect(sent).toHaveLength(0)),
    );
  });

  it.effect("sends nothing when the waitlist row is gone", () => {
    const sent: Array<HttpClientRequest.HttpClientRequest> = [];

    return postEvent({ _tag: "account_created" }, { row: null, sent }).pipe(
      Effect.tap(() => expect(sent).toHaveLength(0)),
    );
  });

  it.effect("treats a 4xx answer as final and never logs the URL", () => {
    const sent: Array<HttpClientRequest.HttpClientRequest> = [];
    const logs: Array<string> = [];
    const captureLogs = Logger.replace(
      Logger.defaultLogger,
      Logger.make(({ logLevel, message }) => {
        logs.push(JSON.stringify({ level: logLevel.label, message }));
      }),
    );

    return Effect.gen(function* () {
      const exit = yield* postEvent({ _tag: "youre_in_sent" }, { statuses: [404], sent }).pipe(
        Effect.provide(captureLogs),
        Effect.exit,
      );

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(sent).toHaveLength(1);
      expect(logs).toContainEqual(expect.stringContaining('"level":"WARN"'));
      expect(logs).toContainEqual(expect.stringContaining('"error":"stream_revoked"'));
      expect(logs.join("\n")).not.toContain("secret-token");
    });
  });

  it.effect.each([429, 503])("retries a %i answer, then fails the job", (status) => {
    const sent: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const fiber = yield* postEvent(
        { _tag: "youre_in_sent" },
        { statuses: [status, status, status], sent },
      ).pipe(Effect.exit, Effect.fork);

      yield* TestClock.adjust(Duration.seconds(10));
      const exit = yield* Fiber.join(fiber);

      expect(sent).toHaveLength(3);
      expect(
        Exit.match(exit, {
          onFailure: (cause) => Option.map(Cause.failureOption(cause), ({ _tag }) => _tag),
          onSuccess: () => Option.none(),
        }),
      ).toStrictEqual(Option.some("WaitlistStreamDeliveryError"));
    });
  });

  it.effect("succeeds once a retried answer recovers", () => {
    const sent: Array<HttpClientRequest.HttpClientRequest> = [];

    return Effect.gen(function* () {
      const fiber = yield* postEvent(
        { _tag: "youre_in_sent" },
        { statuses: [502, 200], sent },
      ).pipe(Effect.exit, Effect.fork);

      yield* TestClock.adjust(Duration.seconds(10));
      const exit = yield* Fiber.join(fiber);

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(sent).toHaveLength(2);
    });
  });
});
