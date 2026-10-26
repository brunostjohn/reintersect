interface ActivityKeyHandlers {
  readonly move: (step: number) => void;
  readonly commit: () => void;
  readonly remove: () => void;
  readonly markUnread: () => void;
}

export const activityKeydown = ({ move, commit, remove, markUnread }: ActivityKeyHandlers) => {
  const keys: Readonly<Record<string, () => void>> = {
    j: () => move(1),
    ArrowDown: () => move(1),
    k: () => move(-1),
    ArrowUp: () => move(-1),
    Enter: commit,
    e: remove,
    u: markUnread,
  };

  return (event: KeyboardEvent) => {
    const action = keys[event.key];

    if (!action || event.metaKey || event.ctrlKey || event.altKey) return;

    event.preventDefault();
    action();
  };
};
