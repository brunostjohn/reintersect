import type { SharedViewerLookup } from "$lib/server/viewer";

declare global {
  interface ImportMetaEnv {
    readonly APP_DEPLOYMENT_ENV: string;
  }

  namespace App {
    interface Error {
      message: string;
      kind?: "missing" | "notReady" | "failed";
    }

    interface Locals {
      viewer: SharedViewerLookup;
    }
  }
}
