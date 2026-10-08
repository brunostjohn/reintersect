import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import { organization } from "better-auth/plugins";
import { describe, expect, it } from "vitest";
import { WORKSPACE_CREATE_PATH } from "./gate";

const BASE_URL = "http://localhost:3999";

const makeAuth = (disabledPaths: ReadonlyArray<string> = [WORKSPACE_CREATE_PATH]) =>
  betterAuth({
    database: memoryAdapter({
      user: [],
      session: [],
      account: [],
      verification: [],
      organization: [],
      member: [],
      invitation: [],
    }),
    baseURL: BASE_URL,
    basePath: "/auth",
    secret: "a-test-secret-that-is-long-enough-for-better-auth",
    emailAndPassword: { enabled: true },
    disabledPaths: [...disabledPaths],
    plugins: [organization()],
  });

const signUp = async (auth: ReturnType<typeof makeAuth>) => {
  const { headers, response } = await auth.api.signUpEmail({
    body: { email: "ana@acme.com", password: "correct-horse-battery", name: "Ana Ruiz" },
    returnHeaders: true,
  });
  const cookie = headers
    .getSetCookie()
    .map((setCookie) => setCookie.split(";")[0])
    .join("; ");

  return { userId: response.user.id, headers: new Headers({ cookie }) };
};

const postCreate = async (auth: ReturnType<typeof makeAuth>) => {
  const { headers } = await signUp(auth);

  headers.set("content-type", "application/json");
  headers.set("origin", BASE_URL);

  return auth.handler(
    new Request(`${BASE_URL}/auth${WORKSPACE_CREATE_PATH}`, {
      method: "POST",
      headers,
      body: JSON.stringify({ name: "Acme", slug: "acme" }),
    }),
  );
};

describe("the workspace create path", () => {
  it("is not reachable over HTTP, even with a session", async () => {
    expect((await postCreate(makeAuth())).status).toBe(404);
    expect((await postCreate(makeAuth([]))).status).toBe(200);
  });

  it("still creates a workspace through the server API for the signed-in caller", async () => {
    const auth = makeAuth();
    const { userId, headers } = await signUp(auth);

    const created = await auth.api.createOrganization({
      headers,
      body: { name: "Acme", slug: "acme" },
    });

    expect(created).toMatchObject({ name: "Acme", slug: "acme" });
    expect(created?.members).toMatchObject([{ userId, role: "owner" }]);
  });

  it("still creates a workspace for a trusted server call without a session", async () => {
    const auth = makeAuth();
    const { userId } = await signUp(auth);

    await expect(
      auth.api.createOrganization({ body: { name: "Acme", slug: "acme", userId } }),
    ).resolves.toMatchObject({ name: "Acme", slug: "acme" });
  });
});
