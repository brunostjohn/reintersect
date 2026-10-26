import type { AppEnv, Hono, TokenMap } from "@emulators/core";
import type { SlackStore } from "@emulators/slack";
import type { EmulatedSlackResponse } from "#testFixtures/slackEmulator/types";
import { Array, Effect, Option, Ref } from "effect";
import { SLACK_EMULATOR_USER_GROUPS } from "#testFixtures/slackEmulator/seed";

export const SLACK_EMULATOR_RESPONSE_PATH = "/response-url";

export interface SlackEmulatorRoutesOptions {
  readonly app: Hono<AppEnv>;
  readonly slack: SlackStore;
  readonly tokenMap: TokenMap;
  readonly responses: Ref.Ref<ReadonlyArray<EmulatedSlackResponse>>;
}

export const addSlackEmulatorRoutes = ({
  app,
  slack,
  tokenMap,
  responses,
}: SlackEmulatorRoutesOptions) => {
  app.post("/api/auth.revoke", (c) =>
    Option.match(Option.fromNullable(c.get("authToken")), {
      onNone: () => c.json({ ok: false, error: "not_authed" }),
      onSome: (token) => {
        Array.forEach(slack.tokens.findBy("token", token), ({ id }) => slack.tokens.delete(id));
        tokenMap.delete(token);

        return c.json({ ok: true, revoked: true });
      },
    }),
  );

  app.post("/api/usergroups.list", (c) => {
    const scopes = c.get("authScopes") ?? c.get("authUser")?.scopes ?? [];

    if (!Array.contains(scopes, "usergroups:read")) {
      return c.json({ ok: false, error: "missing_scope", needed: "usergroups:read" });
    }

    return c.json({
      ok: true,
      usergroups: Array.map(SLACK_EMULATOR_USER_GROUPS, (group) => ({ ...group, date_delete: 0 })),
    });
  });

  app.post(`${SLACK_EMULATOR_RESPONSE_PATH}/:id`, async (c) => {
    const body: unknown = await c.req.json();

    Effect.runSync(Ref.update(responses, Array.append({ id: c.req.param("id"), body })));

    return c.json({ ok: true });
  });
};
