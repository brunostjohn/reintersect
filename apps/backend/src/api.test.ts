import { OpenApi } from "@effect/platform";
import { describe, expect, it } from "@effect/vitest";
import { Api } from "#api";

describe("OpenAPI specification", () => {
  it("generates for every endpoint the backend serves", () => {
    const spec = OpenApi.fromApi(Api);

    expect(Object.keys(spec.paths)).toContain("/chat");
  });
});
