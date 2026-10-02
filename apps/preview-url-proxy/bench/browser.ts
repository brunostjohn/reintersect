import type { Browser, BrowserContextOptions } from "@playwright/test";
import { chromium } from "@playwright/test";
import { Effect } from "effect";
import { BenchBrowserError, causeMessage } from "./errors.ts";

export const attempt = <A>(operation: string, run: () => Promise<A>) =>
  Effect.tryPromise({
    try: run,
    catch: (cause) => new BenchBrowserError({ operation, message: causeMessage(cause) }),
  });

export const launchBrowser = (headed: boolean) =>
  Effect.acquireRelease(
    attempt("browser.launch", () => chromium.launch({ channel: "chromium", headless: !headed })),
    (browser) => attempt("browser.close", () => browser.close()).pipe(Effect.orDie),
  );

export const openContext = (browser: Browser, options: BrowserContextOptions) =>
  Effect.acquireRelease(
    attempt("browser.newContext", () => browser.newContext(options)),
    (context) => attempt("context.close", () => context.close()).pipe(Effect.orDie),
  );
