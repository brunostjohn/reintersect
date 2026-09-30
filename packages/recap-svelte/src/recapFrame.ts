type FrameWrite = () => void;

interface FrameRead {
  readonly read: () => FrameWrite;
}

const pending = new Set<FrameRead>();

const flush = () => {
  const reads = [...pending];

  pending.clear();

  const writes = reads.map(({ read }) => read());

  for (const write of writes) write();
};

export const readThenWrite = (read: () => FrameWrite) => {
  const job: FrameRead = { read };

  if (pending.size === 0) requestAnimationFrame(flush);

  pending.add(job);

  return () => {
    pending.delete(job);
  };
};
