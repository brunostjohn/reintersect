export const RSVP_FIXTURE_API_ORIGIN = "https://dev.api-internal.corp.reintersect.com";

export const RSVP_FIXTURE_SHARE_TOKEN = "call-share-7k2m";

export const RSVP_FIXTURE_SCHEDULED_FOR = Date.UTC(2026, 8, 30, 15, 0);

export const RSVP_FIXTURE_ENDS_AT = Date.UTC(2026, 8, 30, 15, 45);

export const RSVP_FIXTURE_ICS = "BEGIN:VCALENDAR\r\nMETHOD:REQUEST\r\nEND:VCALENDAR\r\n";

export const RSVP_FIXTURE_TOKENS = {
  open: "inv4k2m9x7open",
  answered: "inv4k2m9x7answered",
  live: "inv4k2m9x7live",
  cancelled: "inv4k2m9x7cancelled",
  unknown: "inv4k2m9x7unknown",
  down: "inv4k2m9x7down",
  limited: "inv4k2m9x7limited",
} as const;

type FixtureStatus = "scheduled" | "live" | "ended" | "cancelled";

interface RsvpWireOptions {
  readonly status?: FixtureStatus;
  readonly rsvp?: "going" | "maybe" | "declined" | null;
  readonly closed?: boolean;
}

export const rsvpWire = ({
  status = "scheduled",
  rsvp = null,
  closed = false,
}: RsvpWireOptions) => ({
  call: {
    title: "Importer launch plan",
    workspaceName: "Acme",
    workspaceLogo: null,
    workspaceLogoTransformedAt: null,
    scheduledFor: RSVP_FIXTURE_SCHEDULED_FOR,
    endsAt: RSVP_FIXTURE_ENDS_AT,
    status,
    shareToken: RSVP_FIXTURE_SHARE_TOKEN,
  },
  inviter: { id: "member-ada", name: "Ada Lovelace", image: null, imageTransformedAt: null },
  invite: { email: "guest@example.com", rsvp, closed },
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const linkInvalid = () => json(404, { _tag: "CallLinkInvalidError", reason: "unknown" });

const readResponse = (token: string | undefined) => {
  if (token === RSVP_FIXTURE_TOKENS.open || token === RSVP_FIXTURE_TOKENS.limited) {
    return json(200, rsvpWire({}));
  }
  if (token === RSVP_FIXTURE_TOKENS.answered) return json(200, rsvpWire({ rsvp: "maybe" }));
  if (token === RSVP_FIXTURE_TOKENS.live) {
    return json(200, rsvpWire({ status: "live", rsvp: "going", closed: true }));
  }
  if (token === RSVP_FIXTURE_TOKENS.cancelled) return json(200, rsvpWire({ closed: true }));
  if (token === RSVP_FIXTURE_TOKENS.down) return new Response(null, { status: 503 });

  return linkInvalid();
};

interface RecordPayload {
  readonly inviteToken: string;
  readonly response: string;
}

const recordResponse = ({ inviteToken, response }: RecordPayload) => {
  if (inviteToken === RSVP_FIXTURE_TOKENS.open || inviteToken === RSVP_FIXTURE_TOKENS.answered) {
    return json(200, {
      title: "Importer launch plan",
      scheduledFor: RSVP_FIXTURE_SCHEDULED_FOR,
      response,
      shareToken: RSVP_FIXTURE_SHARE_TOKEN,
    });
  }
  if (inviteToken === RSVP_FIXTURE_TOKENS.live) {
    return json(409, { _tag: "CallRsvpClosedError", reason: "live" });
  }
  if (inviteToken === RSVP_FIXTURE_TOKENS.limited) {
    return json(429, { _tag: "RateLimitError", message: "Too many answers" });
  }

  return linkInvalid();
};

const calendarResponse = (token: string | undefined) => {
  if (token === RSVP_FIXTURE_TOKENS.open) {
    return new Response(RSVP_FIXTURE_ICS, {
      status: 200,
      headers: {
        "content-type": "text/calendar; charset=utf-8; method=REQUEST",
        "content-disposition": 'attachment; filename="invite.ics"',
        "set-cookie": "backend=1",
      },
    });
  }
  if (token === RSVP_FIXTURE_TOKENS.down) return new Response(null, { status: 503 });

  return linkInvalid();
};

export const fakeRsvpBackendFetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const request = input instanceof Request ? input : new Request(input, init);
  const url = new URL(request.url);

  if (!url.href.startsWith(RSVP_FIXTURE_API_ORIGIN)) return new Response(null, { status: 404 });
  if (request.method === "POST" && url.pathname === "/call-rsvp") {
    return recordResponse(await request.json());
  }

  if (url.pathname.endsWith("/invite.ics")) return calendarResponse(url.pathname.split("/").at(-2));

  return readResponse(url.pathname.split("/").at(-1));
};
