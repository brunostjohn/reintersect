import type { MutatorResult } from "@reintersect/database/zero";
import type { PublicLinkRow, PublicLinkTarget } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { useZero } from "@reintersect/database/zero/react";
import { isPublicLinkPlaceholder } from "@reintersect/effect/publicLinks";
import { mutators } from "@reintersect/zero";
import { useState } from "react";
import { observeMutation } from "@/lib/optimisticMutation";
import { showToast } from "@/lib/toast";

interface Rotation {
  readonly placeholder: string;
  readonly previousToken: string;
}

interface InFlight {
  readonly create: boolean;
  readonly rotate: boolean;
}

interface TrackOptions {
  readonly key: keyof InFlight;
  readonly failure: string;
  readonly mutate: () => MutatorResult;
}

interface WritesOptions {
  readonly target: PublicLinkTarget | undefined;
  readonly link: PublicLinkRow | undefined;
}

const IDLE: InFlight = { create: false, rotate: false };

const failWith = (title: string) => (ok: boolean) => {
  if (!ok) showToast({ kind: "error", title });
};

const displayedToken = (link: PublicLinkRow | undefined, rotation: Rotation | null) => {
  if (link === undefined) return { placeholder: false, rotatingFrom: null, token: null };

  const placeholder = isPublicLinkPlaceholder(link.token);
  const rotatingFrom =
    rotation !== null && rotation.placeholder === link.token ? rotation.previousToken : null;

  return { placeholder, rotatingFrom, token: placeholder ? rotatingFrom : link.token };
};

export const usePublicLinkWrites = ({ target, link }: WritesOptions) => {
  const z = useZero();
  const [rotation, setRotation] = useState<Rotation | null>(null);
  const [inFlight, setInFlight] = useState(IDLE);

  const shown = displayedToken(link, rotation);

  const track = ({ key, failure, mutate }: TrackOptions) => {
    setInFlight((current) => ({ ...current, [key]: true }));
    void observeMutation(mutate).confirmed.then((ok) => {
      setInFlight((current) => ({ ...current, [key]: false }));
      failWith(failure)(ok);
    });
  };

  const create = (includeReplies: boolean) => {
    if (target === undefined) return;

    track({
      key: "create",
      failure: m.public_links_create_failed(),
      mutate: () =>
        z.mutate(
          mutators.publicLinks.create({
            ...target,
            id: createId(),
            includeReplies,
            token: createId(),
          }),
        ),
    });
  };

  const rotate = (includeReplies: boolean) => {
    if (link === undefined || shown.token === null) return;

    const token = createId();

    setRotation({ placeholder: token, previousToken: shown.token });
    track({
      key: "rotate",
      failure: m.public_links_update_failed(),
      mutate: () => z.mutate(mutators.publicLinks.rotate({ id: link.id, includeReplies, token })),
    });
  };

  const update = () => {
    if (link !== undefined) rotate(link.includeReplies);
  };

  const setIncludeReplies = (includeReplies: boolean) => {
    if (link !== undefined && link.includeReplies !== includeReplies) rotate(includeReplies);
  };

  const stop = () => {
    if (link === undefined) return;

    void observeMutation(() => z.mutate(mutators.publicLinks.stop({ id: link.id }))).confirmed.then(
      failWith(m.public_links_stop_failed()),
    );
  };

  return { shown, inFlight, create, update, setIncludeReplies, stop };
};
