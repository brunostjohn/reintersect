import { tipc } from "@egoist/tipc/main";
import type { InboxNotification } from "@novu/js";
import { app, nativeImage, Notification } from "electron";
import { z } from "zod";
import { openUrl } from ".";

const t = tipc.create();

const getAvatarIfExists = async (avatar?: string | null) => {
  if (!avatar) return undefined;
  const image = await fetch(avatar).then((res) => res.blob());
  const nativeImg = nativeImage.createFromBuffer(Buffer.from(await image.arrayBuffer()));
  return nativeImg;
};

const newCirclePostSchema = z.object({
  circleName: z.string(),
  circleEmoji: z.string(),
  circleId: z.string(),
  workflow: z.literal("new-circle-post"),
});

const resolveTitleSubtitle = ({ data, subject }: Pick<InboxNotification, "data" | "subject">) => {
  const newCirclePost = newCirclePostSchema.safeParse(data);

  if (newCirclePost.success) {
    return {
      title: "New conversation",
      subtitle: `${newCirclePost.data.circleEmoji}${newCirclePost.data.circleName}`,
    };
  }

  return {
    title: subject,
    subtitle: undefined,
  };
};

// this is confusing as shit so im leaving it here for posterity
// this is a trpc router that's used for electron ipc.
// normal ipc isn't type safe at all so this is a way to make it less of a mess.
export const router = {
  notify: t.procedure
    .input<InboxNotification>()
    .action(
      async ({
        input: { avatar: avatarUrl, body, subject, data, redirect: { url } = { url: undefined } },
      }) => {
        const avatar = await getAvatarIfExists(avatarUrl);
        const { title, subtitle } = resolveTitleSubtitle({ data, subject });

        const notification = new Notification({
          icon: avatar,
          body,
          title,
          subtitle,
        });

        notification.once("click", () => {
          notification.close();
          if (url) {
            openUrl(url);
          }
        });

        notification.urgency = "normal";

        notification.show();

        return {
          success: true,
        };
      }
    ),
  setBadgeCount: t.procedure.input<number>().action(async ({ input }) => {
    if (input === 0) {
      app.dock.setBadge("");
      return;
    }

    app.dock.setBadge(input.toString());
  }),
};

export type Router = typeof router;
