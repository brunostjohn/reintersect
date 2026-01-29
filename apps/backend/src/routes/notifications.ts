import { log } from "@/log";
import { createElysia } from ".";
import { createPubSub } from "@/utils";

export const notificationsHandle = createElysia({
  guardOrg: true,
  guardUser: true,
  detail: { tags: ["Notifications"] },
}).group("/notifications", { parse: () => null }, (group) =>
  group
    .derive(async ({ member }) => {
      if (!member.id) {
        return { pub: null, sub: null };
      }

      const { pub, sub } = await createPubSub(`reintersect::notifications::${member.id}`, (err) => {
        log.error({ err, memberId: member.id }, "Error creating pubsub");
      });

      return { pub, sub };
    })
    .ws("/listen", {
      closeOnBackpressureLimit: true,
      open: async (ws) => {
        if (!ws.data.sub || !ws.data.pub) {
          await ws.close(4000);
          return;
        }

        ws.data.sub.on("message", (channel, message) => {
          if (channel === `reintersect::notifications::${ws.data.member.id}`) {
            ws.send({ message, type: "notificationSerialised" });
          }
        });
      },
      message: async (ws, { type }) => {
        if (type === "heartbeat") {
          await ws.send({ type: "heartbeat" });
        }
      },
      close: async (ws) => {
        ws.data.sub?.unsubscribe(`reintersect::notifications::${ws.data.member.id}`);
        await ws.data.sub?.quit();
      },
    })
);
