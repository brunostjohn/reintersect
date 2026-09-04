let claimed = false;

export const claimDiffsWarmup = () => {
  if (claimed) return false;

  claimed = true;
  return true;
};
