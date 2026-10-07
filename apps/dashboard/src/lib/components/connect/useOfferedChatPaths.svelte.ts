import { queries } from "@reintersect/zero";
import { useZeroQuery } from "$lib/components/zero";
import { chatPathsCopy, offeredChatPaths } from "./connectDialogPaths";
import { useDiscordConnectFlag } from "./useDiscordConnectFlag.svelte";

export const useOfferedChatPaths = (teamId: () => string | undefined) => {
  const discordConnectFlag = useDiscordConnectFlag();
  const query = useZeroQuery(() => {
    const id = teamId();

    return id === undefined ? undefined : queries.connect.forCircle({ teamId: id });
  });

  const paths = $derived(
    offeredChatPaths({
      peers: query.current?.connection?.peers ?? [],
      discordEnabled: discordConnectFlag.flagValue === true,
    }),
  );
  const copy = $derived(chatPathsCopy(paths));

  return {
    get paths() {
      return paths;
    },
    get copy() {
      return copy;
    },
  };
};
