import { useEffect, useState } from "react";

export const useAfterFirstFrame = () => {
  const [painted, setPainted] = useState(false);

  useEffect(() => {
    const frame = requestAnimationFrame(() => setPainted(true));

    return () => cancelAnimationFrame(frame);
  }, []);

  return painted;
};
