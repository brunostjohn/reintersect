import type { MemoryPost } from "#memory/postSource";
import { actorIdentity } from "@reintersect/effect/utils";
import { Option } from "effect";

const memberOwner = (member: { readonly id: string; readonly userId: string } | null) =>
  Option.map(Option.fromNullable(member), ({ id, userId }) => ({ memberId: id, userId }));

export const memoryOwner = (
  post: Pick<MemoryPost, "author" | "promotedByMember" | "appStream">,
) => {
  const author = actorIdentity(post.author);

  return Option.firstSomeOf([
    Option.all({ memberId: author.memberId, userId: author.userId }),
    memberOwner(post.promotedByMember),
    memberOwner(post.appStream?.createdByMember ?? null),
  ]);
};
