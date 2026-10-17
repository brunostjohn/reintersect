import { useState } from "react";

export const useChangedSinceMount = <T>(value: T) => {
  const [seen, setSeen] = useState({ value, changed: false });

  if (!Object.is(seen.value, value)) setSeen({ value, changed: true });

  return seen.changed || !Object.is(seen.value, value);
};
