import type { ReactNode } from "react";
import type { ReactionGroup } from "./reactionActors";
import { createContext, useContext, useEffect, useId, useState } from "react";
import { ReactionActorsSheet } from "./ReactionActorsSheet";
import { useReactionActorsSheet } from "./useReactionActorsSheet";

interface ReactionActorsRequest {
  readonly owner: string;
  readonly groups: ReadonlyArray<ReactionGroup>;
  readonly emoji: string | null;
}

interface ReactionActorsHostValue {
  readonly show: (request: ReactionActorsRequest) => void;
  readonly refresh: (owner: string, groups: ReadonlyArray<ReactionGroup>) => void;
}

interface ShownOwner {
  owner: string | null;
}

const ReactionActorsHostContext = createContext<ReactionActorsHostValue | null>(null);

export interface ReactionActorsHostProps {
  readonly children: ReactNode;
}

export const ReactionActorsHost = ({ children }: ReactionActorsHostProps) => {
  const [request, setRequest] = useState<ReactionActorsRequest | null>(null);
  const [open, setOpen] = useState(false);
  const [host] = useState((): ReactionActorsHostValue => {
    const shown: ShownOwner = { owner: null };

    return {
      show: (next) => {
        shown.owner = next.owner;
        setRequest(next);
        setOpen(true);
      },
      refresh: (owner, groups) => {
        if (shown.owner !== owner) return;

        setRequest((current) =>
          current === null || current.groups === groups ? current : { ...current, groups },
        );
      },
    };
  });

  return (
    <ReactionActorsHostContext.Provider value={host}>
      {children}
      {request === null ? null : (
        <ReactionActorsSheet
          open={open}
          groups={request.groups}
          emoji={request.emoji}
          onSelect={(emoji) => setRequest((current) => current && { ...current, emoji })}
          onClose={() => setOpen(false)}
        />
      )}
    </ReactionActorsHostContext.Provider>
  );
};

export interface ReactionActorsOptions {
  readonly groups: ReadonlyArray<ReactionGroup>;
  readonly ownerKey?: string;
}

export const useReactionActors = ({ groups, ownerKey }: ReactionActorsOptions) => {
  const host = useContext(ReactionActorsHostContext);
  const instance = useId();
  const local = useReactionActorsSheet();
  const owner = ownerKey ?? instance;

  useEffect(() => host?.refresh(owner, groups), [host, owner, groups]);

  return {
    show: (emoji?: string) => {
      if (host === null) {
        local.show(emoji);
        return;
      }

      host.show({ owner, groups, emoji: emoji ?? null });
    },
    localSheet: host === null ? local.sheet : null,
  };
};
