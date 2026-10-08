import type { StarterMemory } from "./memory";
import { Option, pipe, Schema } from "effect";
import Storage from "expo-sqlite/kv-store";
import { useRef, useState } from "react";
import { localDateKey } from "./localDate";
import { EMPTY_STARTER_MEMORY, pruneExpired, rollDay, StarterMemorySchema } from "./memory";

const STARTER_MEMORY_STORAGE_PREFIX = "reintersect::preferences::agent-starters";

const starterMemoryStorageKey = (memberId: string) =>
  `${STARTER_MEMORY_STORAGE_PREFIX}::${memberId}`;

const decodeStoredMemory = Schema.decodeUnknownOption(Schema.parseJson(StarterMemorySchema));

const readStored = Option.liftThrowable((key: string) => Storage.getItemSync(key));

const writeStored = Option.liftThrowable((key: string, value: string) =>
  Storage.setItemSync(key, value),
);

const readStarterMemory = (memberId: string) =>
  pipe(
    readStored(starterMemoryStorageKey(memberId)),
    Option.flatMap(Option.fromNullable),
    Option.flatMap(decodeStoredMemory),
    Option.getOrElse(() => EMPTY_STARTER_MEMORY),
  );

export interface StarterMemoryOptions {
  memberId: string;
  now: number;
}

export const useStarterMemory = ({ memberId, now }: StarterMemoryOptions) => {
  const stored = useRef<StarterMemory | null>(null);
  const [, setRevision] = useState(0);

  if (stored.current === null) {
    stored.current = rollDay(pruneExpired(readStarterMemory(memberId), now), localDateKey(now));
  }

  const read = () => stored.current ?? EMPTY_STARTER_MEMORY;

  const update = (transform: (memory: StarterMemory) => StarterMemory) => {
    const next = transform(read());

    stored.current = next;
    writeStored(starterMemoryStorageKey(memberId), JSON.stringify(next));
    setRevision((revision) => revision + 1);
  };

  return { read, update };
};
