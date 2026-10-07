import { HttpClient } from "@effect/platform";
import { Slack } from "@reintersect/effect/services";
import { ConfigProvider, Effect, Exit, Layer, Option } from "effect";
import { afterAll, describe, expect, it } from "vitest";
import { fakeSlackUserCookie } from "./oidc";
import { startFakeSlack } from "./server";

const REDIRECT_URI = "http://127.0.0.1:9/connect/view/auth/slack/callback";

const PRIYA = { userId: "UPRIYA", teamId: "TLUMEN", name: "Priya Natarajan" };

const fakeSlack = startFakeSlack(0);

afterAll(async () => {
  await (await fakeSlack).close();
});

const unusedHttpClient = HttpClient.make(() => Effect.die("The HTTP client is not used here"));

const run = async <A, E>(effect: Effect.Effect<A, E, Slack>) => {
  const config = ConfigProvider.fromMap(
    new Map([
      ["SLACK_API_BASE_URL", `http://127.0.0.1:${(await fakeSlack).port}`],
      ["SLACK_CONNECT_CLIENT_ID", "e2e-slack-connect-client"],
      ["SLACK_CONNECT_CLIENT_SECRET", "e2e-slack-connect-secret"],
    ]),
  );
  const exit = await Effect.runPromiseExit(
    effect.pipe(
      Effect.provide(
        Slack.Default.pipe(
          Layer.provide(Layer.succeed(HttpClient.HttpClient, unusedHttpClient)),
          Layer.provide(Layer.setConfigProvider(config)),
        ),
      ),
    ),
  );

  if (Exit.isFailure(exit)) throw new Error(`Slack call failed: ${exit.cause.toString()}`);

  return exit.value;
};

const authorize = async (cookie: string | undefined) => {
  const authorizeUrl = await run(
    Effect.flatMap(Slack, (slack) =>
      slack.connectOpenIdAuthorizeUrl({
        state: "view-state",
        nonce: "view-nonce",
        redirectUri: REDIRECT_URI,
      }),
    ),
  );
  const response = await fetch(authorizeUrl, {
    redirect: "manual",
    headers: cookie === undefined ? {} : { cookie },
  });

  expect(response.status).toBe(302);

  return new URL(response.headers.get("location") ?? "");
};

describe("fake Slack OpenID Connect", () => {
  it("signs in the person the browser cookie names and returns the nonce it was given", async () => {
    const { name, value } = fakeSlackUserCookie(PRIYA);
    const callback = await authorize(`${name}=${value}`);
    const claims = await run(
      Effect.flatMap(Slack, (slack) =>
        slack.connectOpenIdExchange({
          code: callback.searchParams.get("code") ?? "",
          redirectUri: REDIRECT_URI,
        }),
      ),
    );

    expect(callback.searchParams.get("state")).toBe("view-state");
    expect(claims).toMatchObject({
      userId: PRIYA.userId,
      teamId: PRIYA.teamId,
      name: Option.some(PRIYA.name),
      nonce: Option.some("view-nonce"),
    });
  });

  it("denies the sign-in when nobody is signed in to the fake Slack", async () => {
    const callback = await authorize(undefined);

    expect(callback.searchParams.get("error")).toBe("access_denied");
    expect(callback.searchParams.get("code")).toBeNull();
  });
});
