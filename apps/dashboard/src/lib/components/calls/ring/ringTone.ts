const RING_INTERVAL_MS = 2400;

const PEAK_GAIN = 0.08;

const NOTE_SECONDS = 0.9;

const NOTES = [
  { frequency: 659.25, offset: 0 },
  { frequency: 987.77, offset: 0.16 },
] as const;

const chime = (context: AudioContext) => {
  NOTES.forEach(({ frequency, offset }) => {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    const start = context.currentTime + offset;

    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(PEAK_GAIN, start + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + NOTE_SECONDS);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(start);
    oscillator.stop(start + NOTE_SECONDS);
  });
};

export const startRingTone = () => {
  if (typeof AudioContext === "undefined") return () => undefined;

  const context = new AudioContext();
  const ring = () => {
    if (context.state === "running") chime(context);
  };

  void context.resume().then(ring, () => undefined);

  const timer = setInterval(ring, RING_INTERVAL_MS);

  return () => {
    clearInterval(timer);
    void context.close().catch(() => undefined);
  };
};
