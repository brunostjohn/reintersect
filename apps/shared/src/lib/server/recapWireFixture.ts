import { guestRecapFixture } from "@reintersect/recap-svelte/fixtures";

export const FIXTURE_API_ORIGIN = "https://dev.api-internal.corp.reintersect.com";

export const FIXTURE_SHARED_ORIGIN = "https://dev.shared-internal.corp.reintersect.com";

export const FIXTURE_ISR_BYPASS_TOKEN = "b7c1d4e9f2a8b3c6d0e5f1a7b2c8d4e9";

export const FIXTURE_TOKENS = {
  shared: "rcp4k2m9x7shared",
  unknown: "rcp4k2m9x7unknown",
  notReady: "rcp4k2m9x7pending",
  down: "rcp4k2m9x7down",
  unreachable: "rcp4k2m9x7offline",
} as const;

export const recapChromeWire = () => {
  const { call, participants, viewerParticipantIds, summary } = guestRecapFixture();

  return {
    call: { ...call, workspaceLogo: null, workspaceLogoTransformedAt: null },
    participants,
    viewerParticipantIds,
    summary,
  };
};

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const recapUnavailable = (reason: "unknown" | "notReady") =>
  json(404, { _tag: "CallRecapUnavailableError", reason });

const backendResponse = (token: string | undefined) => {
  if (token === FIXTURE_TOKENS.shared) return json(200, recapChromeWire());
  if (token === FIXTURE_TOKENS.notReady) return recapUnavailable("notReady");
  if (token === FIXTURE_TOKENS.down) return new Response(null, { status: 503 });

  return recapUnavailable("unknown");
};

export const fakeBackendFetch = (input: RequestInfo | URL) => {
  const url = new URL(input instanceof Request ? input.url : input);
  const token = url.pathname.split("/").at(-1);

  if (!url.href.startsWith(FIXTURE_API_ORIGIN)) {
    return Promise.resolve(new Response(null, { status: 404 }));
  }
  if (token === FIXTURE_TOKENS.unreachable) return Promise.reject(new TypeError("fetch failed"));

  return Promise.resolve(backendResponse(token));
};
