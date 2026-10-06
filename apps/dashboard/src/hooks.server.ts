import type { Handle } from "@sveltejs/kit";
import { dev } from "$app/environment";
import { APOLLO_IMAGE_ORIGIN } from "$lib/pwa/runtimeImageCache";
import { resolveServiceOrigin } from "$lib/serviceOrigins";

export const handle: Handle = ({ event, resolve }) => {
  const deploymentEnvironment = import.meta.env.APP_DEPLOYMENT_ENV ?? "undeployed";
  if (
    dev ||
    deploymentEnvironment === "undeployed" ||
    String(import.meta.env.VITE_PLAYWRIGHT) === "true" ||
    String(import.meta.env.VITE_SANDBOX_PREVIEW) === "true"
  )
    return resolve(event);

  const apiOrigin = resolveServiceOrigin({
    deploymentEnvironment,
    location: undefined,
    service: "api",
  });
  // i18n-ignore: HTML resource hints
  const hints = `<link rel="preconnect" href="${apiOrigin}" crossorigin="use-credentials">
<link rel="dns-prefetch" href="${apiOrigin}">
<link rel="preconnect" href="${APOLLO_IMAGE_ORIGIN}" crossorigin="anonymous">
<link rel="dns-prefetch" href="${APOLLO_IMAGE_ORIGIN}">`;

  return resolve(event, {
    // i18n-ignore: HTML head injection
    transformPageChunk: ({ html }) => html.replace("<head>", `<head>\n${hints}`),
  });
};
