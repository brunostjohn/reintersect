const PRIVATE_HEADERS = { "cache-control": "no-store" };

export const errorResponse = (status: number, error: string) =>
  Response.json({ error }, { status, headers: PRIVATE_HEADERS });
