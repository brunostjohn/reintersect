import { describe, expect, it } from "@effect/vitest";
import { Effect, Layer, TestClock } from "effect";
import { AppInteractiveDeliveries } from "#services/apps/delivery/interactive";
import {
  APP_ID,
  type ContextRow,
  capturingClient,
  contextRow,
  fakePrisma,
  INSTALL_ID,
  interactiveLayer,
  jsonResponse,
  NOW_MS,
  type SentRequest,
  SIGNING_KEY_ENVELOPE,
} from "#services/apps/delivery/testFixtures";

const BLOCK = {
  id: "block_1",
  type: "go-no-go",
  props: { service: "api" },
  state: { votes: 0 },
  revision: 2,
};

const TREE = {
  type: "uiBlock" as const,
  attrs: { catalog: 1, summary: "Ship the api?" },
  content: [{ type: "uiText" }],
};

const ACTOR = {
  id: "member_1",
  timeZone: "Europe/Dublin",
  user: { name: "Bruno St John", firstName: null, lastName: null },
};

interface Scenario {
  readonly install?: ContextRow;
  readonly installSettings?: unknown;
  readonly reply: (request: SentRequest) => Response | undefined;
}

const exchange = <A, E>(
  { install = contextRow(), installSettings, reply }: Scenario,
  call: (deliveries: AppInteractiveDeliveries) => Effect.Effect<A, E>,
) => {
  const sent: Array<SentRequest> = [];
  const created: Array<unknown> = [];
  const platform = Layer.merge(
    fakePrisma({
      install,
      signingKeyEnvelope: SIGNING_KEY_ENVELOPE,
      installSettings,
      member: ACTOR,
      created,
    }),
    capturingClient(sent, reply),
  );

  return Effect.gen(function* () {
    yield* TestClock.setTime(NOW_MS);

    const deliveries = yield* AppInteractiveDeliveries;

    const outcome = yield* call(deliveries).pipe(Effect.either);

    return { outcome, sent, created };
  }).pipe(Effect.provide(interactiveLayer(platform)));
};

const render = (deliveries: AppInteractiveDeliveries) =>
  deliveries.blockRender({
    installId: INSTALL_ID,
    actorMemberId: ACTOR.id,
    data: { block: BLOCK, mode: "interactive" },
  });

const act = (deliveries: AppInteractiveDeliveries) =>
  deliveries.blockAction({
    installId: INSTALL_ID,
    actorMemberId: ACTOR.id,
    data: {
      block: BLOCK,
      action: { name: "approve", args: { level: 1 } },
      tallies: {},
      invocationId: "invocation_1",
      interactionToken: "reiint_secret",
    },
  });

const runCommand = (deliveries: AppInteractiveDeliveries) =>
  deliveries.commandRun({
    installId: INSTALL_ID,
    actorMemberId: ACTOR.id,
    data: {
      command: "deploy",
      options: {
        service: "api",
        reviewer: { kind: "member", memberId: "member_2", name: "Fabia" },
      },
      surface: { kind: "circle", circleId: "circle_1", conversationId: null },
      invocationId: "invocation_1",
      interactionToken: "reiinv_secret",
    },
  });

describe("AppInteractiveDeliveries", () => {
  it.effect("delivers command.run, decodes an invocation answer and accepts a deferral", () =>
    Effect.gen(function* () {
      const answered = yield* exchange(
        {
          reply: () =>
            jsonResponse({ visibility: "private", notice: { tone: "info", text: "Queued" } }),
        },
        runCommand,
      );
      const deferred = yield* exchange(
        { reply: () => jsonResponse({ visibility: "public" }, 202) },
        runCommand,
      );
      const invalid = yield* exchange({ reply: () => jsonResponse({ reply: {} }) }, runCommand);

      expect(JSON.parse(answered.sent[0]?.body ?? "{}")).toMatchObject({
        type: "command.run",
        data: { command: "deploy", surface: { kind: "circle", circleId: "circle_1" } },
      });
      expect(answered.outcome).toMatchObject({
        right: { _tag: "Completed", result: { visibility: "private", notice: { text: "Queued" } } },
      });
      expect(deferred.outcome).toMatchObject({
        right: { _tag: "Deferred", visibility: "public" },
      });
      expect(invalid.outcome).toMatchObject({
        left: { _tag: "AppDeliveryResponseInvalidError", reason: "SchemaMismatch" },
      });
    }),
  );

  it.effect("takes a command deferral's visibility from its body and refuses any other body", () =>
    Effect.gen(function* () {
      const privately = yield* exchange(
        { reply: () => jsonResponse({ visibility: "private" }, 202) },
        runCommand,
      );
      const empty = yield* exchange(
        { reply: () => new Response(null, { status: 202 }) },
        runCommand,
      );
      const unknown = yield* exchange(
        { reply: () => jsonResponse({ visibility: "everyone" }, 202) },
        runCommand,
      );
      const padded = yield* exchange(
        { reply: () => jsonResponse({ visibility: "public", content: "Working" }, 202) },
        runCommand,
      );

      expect(privately.outcome).toMatchObject({
        right: { _tag: "Deferred", visibility: "private" },
      });
      expect(empty.outcome).toMatchObject({
        left: { _tag: "AppDeliveryResponseInvalidError", reason: "NotJson" },
      });
      expect(unknown.outcome).toMatchObject({ left: { reason: "SchemaMismatch" } });
      expect(padded.outcome).toMatchObject({ left: { reason: "SchemaMismatch" } });
    }),
  );

  it.effect("decodes a render result and logs a delivered interactive row", () =>
    Effect.gen(function* () {
      const { outcome, sent, created } = yield* exchange(
        { reply: () => jsonResponse({ tree: TREE, actions: { a0: { name: "approve" } } }) },
        render,
      );

      const [request] = sent;
      const envelope = JSON.parse(request.body);

      expect(outcome).toMatchObject({
        _tag: "Right",
        right: { _tag: "Completed", result: { tree: TREE, actions: { a0: { name: "approve" } } } },
      });
      expect(request.headers["reintersect-delivery"]).toBe("interactive");
      expect(envelope).toMatchObject({
        type: "block.render",
        actor: { memberId: ACTOR.id, name: "Bruno St John" },
        timeZone: "Europe/Dublin",
        data: { block: BLOCK, mode: "interactive" },
      });
      expect(created).toEqual([
        expect.objectContaining({
          id: envelope.id,
          appId: APP_ID,
          installId: INSTALL_ID,
          class: "Interactive",
          type: "block.render",
          status: "Delivered",
          attempts: 1,
          responseStatus: 200,
          lastError: null,
        }),
      ]);
    }),
  );

  it.effect("returns a deferral for actions and never stores the interaction token", () =>
    Effect.gen(function* () {
      const { outcome, sent, created } = yield* exchange(
        { reply: () => new Response(null, { status: 202 }) },
        act,
      );

      expect(outcome).toMatchObject({ right: { _tag: "Deferred" } });
      expect(JSON.parse(sent[0].body).data.interactionToken).toBe("reiint_secret");
      expect(created).toEqual([
        expect.objectContaining({ status: "Delivered", responseStatus: 202 }),
      ]);
      expect(JSON.stringify(created)).not.toContain("reiint_secret");
    }),
  );

  it.effect("delivers an action without input when the caller passes an absent input", () =>
    Effect.gen(function* () {
      const { outcome, sent } = yield* exchange(
        { reply: () => new Response(null, { status: 202 }) },
        (deliveries) =>
          deliveries.blockAction({
            installId: INSTALL_ID,
            actorMemberId: ACTOR.id,
            data: {
              block: BLOCK,
              action: { name: "approve", args: { level: 1 } },
              input: undefined,
              tallies: {},
              invocationId: "invocation_1",
              interactionToken: "reiint_secret",
            },
          }),
      );

      expect(outcome).toMatchObject({ right: { _tag: "Deferred" } });
      expect(JSON.parse(sent[0].body).data).not.toHaveProperty("input");
    }),
  );

  it.effect("rejects a deferral for a render and logs the failure category", () =>
    Effect.gen(function* () {
      const { outcome, created } = yield* exchange(
        { reply: () => new Response(null, { status: 202 }) },
        render,
      );

      expect(outcome).toMatchObject({
        left: { _tag: "AppDeliveryResponseInvalidError", reason: "UnexpectedDeferral" },
      });
      expect(created).toEqual([
        expect.objectContaining({ status: "Failed", lastError: "unexpected_deferral" }),
      ]);
    }),
  );

  it.effect("maps error statuses, malformed bodies and invalid results to typed failures", () =>
    Effect.gen(function* () {
      const failed = yield* exchange({ reply: () => jsonResponse({}, 500) }, render);
      const garbled = yield* exchange({ reply: () => new Response("not json") }, render);
      const invalid = yield* exchange({ reply: () => jsonResponse({ tree: TREE }) }, render);

      expect(failed.outcome).toMatchObject({
        left: { _tag: "AppDeliveryStatusError", status: 500 },
      });
      expect(failed.created).toEqual([
        expect.objectContaining({ lastError: "http_status", responseStatus: 500 }),
      ]);
      expect(garbled.outcome).toMatchObject({ left: { reason: "NotJson" } });
      expect(invalid.outcome).toMatchObject({ left: { reason: "SchemaMismatch" } });
    }),
  );

  it.effect("logs an unreadable sealed install config as a failed delivery without sending", () =>
    Effect.gen(function* () {
      const { outcome, sent, created } = yield* exchange(
        { installSettings: { apiToken: { $sealed: "not-an-envelope" } }, reply: () => undefined },
        render,
      );

      expect(outcome).toMatchObject({
        left: { _tag: "AppInstallConfigUnreadableError", installId: INSTALL_ID },
      });
      expect(sent).toEqual([]);
      expect(created).toEqual([
        expect.objectContaining({ status: "Failed", lastError: "install_config_unreadable" }),
      ]);
    }),
  );

  it.effect("refuses suspended installs and archived apps before calling the app", () =>
    Effect.gen(function* () {
      const suspended = yield* exchange(
        { install: contextRow({ install: { status: "Suspended" } }), reply: () => undefined },
        render,
      );
      const archived = yield* exchange(
        { install: contextRow({ app: { archivedAt: new Date(NOW_MS) } }), reply: () => undefined },
        render,
      );

      expect(suspended.outcome).toMatchObject({
        left: { _tag: "AppDeliveryInstallUnavailableError", reason: "Inactive" },
      });
      expect(archived.outcome).toMatchObject({ left: { reason: "AppArchived" } });
      expect([...suspended.sent, ...archived.sent, ...suspended.created]).toEqual([]);
    }),
  );
});
