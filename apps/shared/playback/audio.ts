export function createAudioOutput(onError?: () => void) {
  let player: HTMLAudioElement | undefined;
  const release = () => {
    if (!player) return;
    player.pause();
    player.removeAttribute('src');
    player.load();
    player = undefined;
  };
  return {
    release,
    play(resource: string, report = false) {
      release();
      const current = new Audio(resource);
      player = current;
      void current.play().catch(() => { if (report && player === current) onError?.(); });
    },
  };
}
