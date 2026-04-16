const createAddMembersDialogState = () => {
  let open = $state(false);
  let slug = $state<string | null>(null);

  return {
    get open() {
      return open;
    },
    set open(value: boolean) {
      open = value;
    },
    get slug() {
      return slug;
    },
    set slug(value: string | null) {
      slug = value;
    },
  };
};

export const addMembersDialogState = createAddMembersDialogState();

export const openAddMembersDialog = (circleSlug: string) => {
  addMembersDialogState.slug = circleSlug;
  addMembersDialogState.open = true;
};
