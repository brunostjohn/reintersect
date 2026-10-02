import type { BenchArgs } from "./options.ts";
import { Console, Effect } from "effect";
import { attempt, launchBrowser, openContext } from "./browser.ts";

export const login = Effect.fn("bench.login")(function* ({ preview, storage }: BenchArgs) {
  const browser = yield* launchBrowser(true);
  const context = yield* openContext(browser, {});
  const page = yield* attempt("context.newPage", () => context.newPage());

  yield* Console.log(
    `Sign in from the opened browser. The session is saved once ${preview.host} finishes loading.`,
  );
  yield* attempt("page.goto", () => page.goto(preview.href, { waitUntil: "commit" }));
  yield* attempt("page.waitForURL", () =>
    page.waitForURL((url) => url.host === preview.host, { waitUntil: "load", timeout: 0 }),
  );
  yield* attempt("context.storageState", () => context.storageState({ path: storage }));
  yield* Console.log(`Saved the preview session to ${storage}`);
}, Effect.scoped);
