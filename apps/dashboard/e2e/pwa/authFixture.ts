import { createServer } from "node:http";

export const createAuthFixture = async (origin: string) => {
  const port = Number(process.env.STACK_E2E_BACKEND_PORT);
  if (!port) throw new Error("Run PWA tests through pnpm stack e2e");
  const server = createServer((request, response) => {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Access-Control-Allow-Credentials", "true");
    response.setHeader(
      "Access-Control-Allow-Headers",
      request.headers["access-control-request-headers"] ?? "content-type",
    );
    response.setHeader("Content-Type", "application/json");
    if (request.method === "OPTIONS") {
      response.writeHead(204);
      response.end();
      return;
    }
    response.writeHead(request.url === "/user/auth-data" ? 401 : 404);
    response.end(JSON.stringify({ _tag: "UnauthorizedError" }));
  });
  await new Promise<void>((done) => server.listen(port, "127.0.0.1", done));

  return async () => {
    server.closeAllConnections();
    await new Promise<void>((done, reject) =>
      server.close((error) => (error ? reject(error) : done())),
    );
  };
};
