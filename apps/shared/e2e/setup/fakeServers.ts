import { startFakeDiscord } from "$dashboard-e2e/fakeDiscord/server";
import { startFakeSlack } from "$dashboard-e2e/fakeSlack/server";

const portOf = (baseUrl: string | undefined) =>
  baseUrl === undefined ? undefined : Number(new URL(baseUrl).port);

const startOn = async <A>(port: number | undefined, start: (port: number) => Promise<A>) =>
  port === undefined ? undefined : start(port);

async function startFakeServers() {
  const fakeSlack = await startOn(portOf(process.env.SLACK_API_BASE_URL), startFakeSlack);
  const fakeDiscord = await startOn(portOf(process.env.DISCORD_API_BASE_URL), startFakeDiscord);

  return async () => {
    await fakeSlack?.close();
    await fakeDiscord?.close();
  };
}

export default startFakeServers;
