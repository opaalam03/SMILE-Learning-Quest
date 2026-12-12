let sharedAudioCtx: AudioContext | null = null;

function getAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function playTone(
  freq: number,
  durationSec: number,
  type: OscillatorType = 'sine',
  gainPeak = 0.09,
  delaySec = 0,
  endFreq?: number,
) {
  const ctx = getAudioCtx();
  if (!ctx) return;
  try {
    const start = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), start + durationSec);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + durationSec + 0.02);
  } catch {
    // Ignore autoplay blocks gracefully
  }
}

export function playCoinSound(enabled: boolean) {
  if (!enabled) return;
  playTone(988, 0.09, 'triangle', 0.08, 0);
  playTone(1319, 0.16, 'triangle', 0.08, 0.075);
}

export function playTrashPickupSound(enabled: boolean) {
  if (!enabled) return;
  playTone(420, 0.08, 'sine', 0.07, 0, 660);
}

export function playKeyPickupSound(enabled: boolean) {
  if (!enabled) return;
  playTone(659, 0.11, 'triangle', 0.09, 0);
  playTone(880, 0.11, 'triangle', 0.09, 0.09);
  playTone(1175, 0.22, 'triangle', 0.09, 0.18);
}

export function playJumpSound(enabled: boolean) {
  if (!enabled) return;
  playTone(260, 0.13, 'sine', 0.06, 0, 520);
}

export function playVehicleHornSound(enabled: boolean, vehicleType: 'car' | 'motorcycle' | 'scooter' | 'bicycle') {
  if (!enabled) return;
  if (vehicleType === 'bicycle' || vehicleType === 'scooter') {
    playTone(1180, 0.12, 'sine', 0.07, 0);
    playTone(1480, 0.14, 'sine', 0.06, 0.09);
    return;
  }
  const base = vehicleType === 'motorcycle' ? 520 : 390;
  playTone(base, 0.13, 'sawtooth', 0.055, 0);
  playTone(base * 1.25, 0.18, 'sawtooth', 0.055, 0.15);
}

export function playRaceCountdownSound(enabled: boolean, stage: 'tick' | 'go') {
  if (!enabled) return;
  if (stage === 'go') {
    playTone(880, 0.14, 'triangle', 0.1, 0);
    playTone(1175, 0.28, 'triangle', 0.1, 0.08);
  } else {
    playTone(523, 0.16, 'sine', 0.08, 0);
  }
}

export function playSuccessSound(enabled: boolean) {
  if (!enabled) return;
  playTone(523, 0.14, 'triangle', 0.08, 0);
  playTone(659, 0.14, 'triangle', 0.08, 0.09);
  playTone(784, 0.24, 'triangle', 0.09, 0.18);
}
