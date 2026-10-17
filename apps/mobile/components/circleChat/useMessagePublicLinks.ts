import { useQuery } from "@reintersect/database/zero/react";
import { isPublicLinkTokenShape } from "@reintersect/effect/schema";
import { queries } from "@reintersect/zero";
import { Array, Option } from "effect";
import { useMemo } from "react";

export const useMessagePublicLinks = (teamId: string) => {
  const [links] = useQuery(queries.publicLinks.circleLinks({ teamId }));

  return useMemo(() => {
    const shared = new Set(
      Array.filterMap(links, ({ token, messageId }) =>
        Option.fromNullable(messageId).pipe(Option.filter(() => isPublicLinkTokenShape(token))),
      ),
    );

    return { hasPublicLink: (messageId: string) => shared.has(messageId) };
  }, [links]);
};
