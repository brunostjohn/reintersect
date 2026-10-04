import type { AppEnv, Hono, TokenMap } from "@emulators/core";
import type { SlackStore } from "@emulators/slack";
import type { EmulatedSlackResponse } from "#testFixtures/slackEmulator/types";
import { Array, Effect, Option, Ref } from "effect";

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

  app.post(`${SLACK_EMULATOR_RESPONSE_PATH}/:id`, async (c) => {
    const body: unknown = await c.req.json();

    Effect.runSync(Ref.update(responses, Array.append({ id: c.req.param("id"), body })));

    return c.json({ ok: true });
  });
};
