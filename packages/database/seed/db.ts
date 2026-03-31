import { PrismaPg } from "@prisma/adapter-pg";
import Redis from "ioredis";
import { PrismaClient } from "@/src";

export const db = new PrismaClient({
  adapter: new PrismaPg({
    connectionString: process.env.DATABASE_URL,
  }),
});

export const redis = new Redis(`redis://localhost:${process.env.IN_PLAYWRIGHT ? 6377 : 6379}`);
