import { expect, type WebSocketRoute } from "@playwright/test";
import { isolatedTest as test } from "$e2e/fixtures";

for (const failure of ["close", "ping timeout"] as const) {
  test(`resubscribes to notifications after a transport ${failure}`, async ({ userPage }) => {
    const connections: WebSocketRoute[] = [];
    const subscriptions: number[] = [];
    const ready: number[] = [];

    await userPage.routeWebSocket("**/wsrpc/notifications", (socket) => {
      const server = socket.connectToServer();
      const index = connections.length;
      connections.push(socket);

      socket.onMessage((message) => {
        if (message.toString().includes("ListenNotifications")) subscriptions.push(index);
        server.send(message);
      });
      server.onMessage((message) => {
        if (failure === "ping timeout" && index === 0 && message.toString().includes('"Pong"'))
          return;
        if (message.toString().includes("notificationReady")) ready.push(index);
        socket.send(message);
      });
    });

    await userPage.goto("/");
    await expect.poll(() => ready).toEqual([0]);
    expect(subscriptions).toEqual([0]);

    if (failure === "close") {
      await connections[0]?.close({ code: 1000, reason: "Notification recovery regression" });
    }

    await expect.poll(() => ready, { timeout: 35_000 }).toEqual([0, 1]);
    expect(subscriptions).toEqual([0, 1]);
    await expect(userPage.getByRole("heading", { name: "Something went wrong" })).toHaveCount(0);
  });
}
