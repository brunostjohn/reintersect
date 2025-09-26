import { z } from "zod";
import { createJob } from "./job";

export const generateHeading = (authors: { firstName: string; id: string }[]) => {
  const uniqueAuthors = authors.filter(
    (author, index, self) => self.findIndex((t) => t.id === author.id) === index
  );

  if (uniqueAuthors.length === 1) {
    return uniqueAuthors[0].firstName;
  }

  if (uniqueAuthors.length === 2) {
    return `${uniqueAuthors[0].firstName} and ${uniqueAuthors[1].firstName}`;
  }

  if (uniqueAuthors.length === 3) {
    return `${uniqueAuthors[0].firstName}, ${uniqueAuthors[1].firstName}, and ${uniqueAuthors[2].firstName}`;
  }

  return `${uniqueAuthors[0].firstName}, ${uniqueAuthors[1].firstName}, and ${uniqueAuthors.length - 2} ${uniqueAuthors.length - 2 === 1 ? "other" : "others"}`;
};

export const createSendDigestedPostReplyNotificationJob = createJob({
  id: "create-send-digested-post-reply-notification",
  payload: z.object({
    postId: z.string(),
    memberId: z.string(),
  }),
  run: async ({ postId, replyId, memberId }) => {
    //
  },
});
