/// <reference lib="WebWorker" />
/// <reference no-default-lib="true"/>
/// <reference lib="esnext" />
/// <reference types="@sveltejs/kit" />

import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from "workbox-precaching";
import { NavigationRoute, registerRoute } from "workbox-routing";
import { build, files, version } from "$service-worker";

const ASSETS = [
  ...build, // the app itself
  ...files, // everything in `static`
];

self.addEventListener("message", (event) => {
  if (event.data && event.data.type === "SKIP_WAITING") self.skipWaiting();
});

precacheAndRoute([...self.__WB_MANIFEST, ...ASSETS.map((url) => ({ url, revision: version }))]);

cleanupOutdatedCaches();

let allowlist;
if (import.meta.env.DEV) allowlist = [/^\/$/];

registerRoute(new NavigationRoute(createHandlerBoundToURL("/"), { allowlist }));
