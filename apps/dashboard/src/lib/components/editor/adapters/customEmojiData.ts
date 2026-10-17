import { fromZeroQuery, setCustomEmojiDataAdapter } from "@reintersect/tiptap-svelte/adapters";
import { queries } from "@reintersect/zero";
import { useZeroQuery } from "@reintersect/zero-svelte";
import { buildAvatarSrcset } from "$lib/attachments/imageSources";
import { wrapApollo } from "$lib/utils";

const DETAIL_TTL = "30s";

export const provideZeroCustomEmojiData = () =>
  setCustomEmojiDataAdapter({
    useAdder: (args) =>
      fromZeroQuery(
        useZeroQuery(
          () => {
            const target = args();

            return target ? queries.people.person({ memberId: target.memberId }) : undefined;
          },
          { ttl: DETAIL_TTL },
        ),
        {
          transformData: (adder) => ({
            id: adder.id,
            user: adder.user
              ? {
                  name: adder.user.name,
                  imageUrl: wrapApollo(adder.user.image),
                  imageSrcset: buildAvatarSrcset(adder.user),
                }
              : null,
          }),
        },
      ),
    useCircle: (args) =>
      fromZeroQuery(
        useZeroQuery(
          () => {
            const target = args();

            return target ? queries.circles.byId({ circleId: target.circleId }) : undefined;
          },
          { ttl: DETAIL_TTL },
        ),
        { transformData: (circle) => ({ name: circle.name, emoji: circle.emoji }) },
      ),
  });
