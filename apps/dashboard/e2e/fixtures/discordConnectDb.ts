import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, PrismaClientService, PrismaService } from "@reintersect/database";
import { Effect, Layer, ManagedRuntime } from "effect";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL, max: 1 });

const DiscordConnectDbRuntime = ManagedRuntime.make(
  PrismaService.Default.pipe(
    Layer.provide(Layer.succeed(PrismaClientService, new PrismaClient({ adapter }))),
  ),
);

export const chatEventStored = (eventId: string) =>
  Effect.gen(function* () {
    const db = yield* PrismaService;

    return (yield* db.connectChatEvent.count({ where: { id: eventId } })) > 0;
  }).pipe(DiscordConnectDbRuntime.runPromise);
