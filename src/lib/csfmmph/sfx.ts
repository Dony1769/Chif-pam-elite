/**
 * Sound design CSFMMPH — timbres feutrés, synthèse WebAudio, aucun fichier.
 *
 * Registre volontairement « gala institutionnel » : mailloches, cloches douces
 * et nappes. Pas de machines à sous, pas de bruit blanc agressif, pas de sons
 * au survol. Tout passe par un bus commun avec compresseur et une petite
 * réverbération de salle, ce qui garde l'ensemble feutré même à plusieurs voix.
 */

export const SFX_NAMES = ['tap', 'success', 'error', 'trophy'] as const;
export type CsfSfx = (typeof SFX_NAMES)[number];

const STORAGE_KEY = 'csf.sound';
const MASTER_GAIN = 0.5;
/** Niveau propre à chaque son : la mailloche reste discrète, la fanfare porte. */
const LEVELS: Record<CsfSfx, number> = { tap: 4.2, success: 3.2, error: 3, trophy: 2.2 };
const SAME_SOUND_GAP_MS = 70;

let audio: AudioContext | null = null;
let bus: GainNode | null = null;
let enabled: boolean | null = null;
const lastPlayed: Partial<Record<CsfSfx, number>> = {};
const listeners = new Set<() => void>();

export function subscribeSound(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function isCsfSfx(value: string | null | undefined): value is CsfSfx {
  return typeof value === 'string' && (SFX_NAMES as readonly string[]).includes(value);
}

/** `off` est la seule valeur qui coupe ; tout le reste (dont l'absence) active. */
export function parseStoredSound(value: string | null): boolean {
  return value !== 'off';
}

export function soundEnabled(): boolean {
  if (enabled !== null) return enabled;
  if (typeof window === 'undefined') return false;
  try {
    enabled = parseStoredSound(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    enabled = true;
  }
  return enabled;
}

export function setSoundEnabled(next: boolean): void {
  enabled = next;
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, next ? 'on' : 'off');
  } catch {
    // Navigation privée : le choix vaut pour la session seulement.
  }
  listeners.forEach((listener) => listener());
  if (next) {
    if (audio?.state === 'suspended') void audio.resume();
    lastPlayed.tap = 0;
    playSfx('tap');
  } else if (audio?.state === 'running') {
    // Couper le son libère le moteur audio au lieu de le laisser tourner à vide.
    void audio.suspend();
  }
}

function impulse(context: AudioContext, seconds: number, decay: number): AudioBuffer {
  const length = Math.floor(context.sampleRate * seconds);
  const buffer = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel += 1) {
    const data = buffer.getChannelData(channel);
    for (let index = 0; index < length; index += 1) {
      const fade = Math.pow(1 - index / length, decay);
      data[index] = (Math.random() * 2 - 1) * fade;
    }
  }
  return buffer;
}

function ensureContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (audio) {
    if (audio.state === 'suspended') void audio.resume();
    return audio;
  }
  const Ctor =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;

  audio = new Ctor();

  bus = audio.createGain();
  bus.gain.value = MASTER_GAIN;

  const compressor = audio.createDynamicsCompressor();
  compressor.threshold.value = -20;
  compressor.knee.value = 26;
  compressor.ratio.value = 3;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.28;

  bus.connect(compressor);
  compressor.connect(audio.destination);

  // Réverbération courte : donne de la profondeur sans traîner.
  const hall = audio.createConvolver();
  hall.buffer = impulse(audio, 1.1, 2.6);
  const hallCut = audio.createBiquadFilter();
  hallCut.type = 'highpass';
  hallCut.frequency.value = 320;
  const wet = audio.createGain();
  wet.gain.value = 0.16;
  bus.connect(hallCut);
  hallCut.connect(hall);
  hall.connect(wet);
  wet.connect(audio.destination);

  return audio;
}

type ToneOptions = {
  freq: number;
  to?: number;
  type?: OscillatorType;
  gain: number;
  attack?: number;
  hold?: number;
  release: number;
  delay?: number;
  cutoff?: number;
  detune?: number;
  pan?: number;
};

function tone(context: AudioContext, out: AudioNode, start: number, options: ToneOptions): void {
  const attack = options.attack ?? 0.006;
  const hold = options.hold ?? 0;
  const at = start + (options.delay ?? 0);

  const osc = context.createOscillator();
  osc.type = options.type ?? 'sine';
  osc.frequency.setValueAtTime(options.freq, at);
  if (options.to) osc.frequency.exponentialRampToValueAtTime(options.to, at + attack + hold + options.release);
  if (options.detune) osc.detune.value = options.detune;

  const env = context.createGain();
  env.gain.setValueAtTime(0.0001, at);
  env.gain.exponentialRampToValueAtTime(options.gain, at + attack);
  if (hold > 0) env.gain.setValueAtTime(options.gain, at + attack + hold);
  env.gain.exponentialRampToValueAtTime(0.0001, at + attack + hold + options.release);

  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = options.cutoff ?? 5200;
  filter.Q.value = 0.35;

  osc.connect(env);
  env.connect(filter);
  if (options.pan) {
    const panner = context.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, options.pan));
    filter.connect(panner);
    panner.connect(out);
  } else {
    filter.connect(out);
  }
  osc.start(at);
  osc.stop(at + attack + hold + options.release + 0.06);
}

function breath(context: AudioContext, out: AudioNode, start: number, seconds: number, gain: number, cutoff: number): void {
  const length = Math.max(1, Math.floor(context.sampleRate * seconds));
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let index = 0; index < length; index += 1) {
    data[index] = Math.random() * 2 - 1;
  }

  const source = context.createBufferSource();
  source.buffer = buffer;

  const filter = context.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = cutoff;
  filter.Q.value = 0.6;

  const env = context.createGain();
  env.gain.setValueAtTime(0.0001, start);
  env.gain.exponentialRampToValueAtTime(gain, start + 0.008);
  env.gain.exponentialRampToValueAtTime(0.0001, start + seconds);

  source.connect(filter);
  filter.connect(env);
  env.connect(out);
  source.start(start);
  source.stop(start + seconds + 0.02);
}

/** Mailloche feutrée : bois + petite cloche, très courte. */
function tap(context: AudioContext, out: AudioNode, start: number): void {
  breath(context, out, start, 0.03, 0.05, 2600);
  tone(context, out, start, { freq: 640, type: 'triangle', gain: 0.055, attack: 0.002, release: 0.075, cutoff: 3400 });
  tone(context, out, start, { freq: 960, gain: 0.03, attack: 0.002, release: 0.06, cutoff: 4200 });
  tone(context, out, start, { freq: 320, gain: 0.035, attack: 0.003, release: 0.1, cutoff: 1200 });
}

/** Deux cloches douces (quinte) + corps chaud : validation enregistrée. */
function success(context: AudioContext, out: AudioNode, start: number): void {
  tone(context, out, start, { freq: 659.25, gain: 0.075, attack: 0.008, release: 0.5, cutoff: 4800 });
  tone(context, out, start, { freq: 1318.5, gain: 0.02, attack: 0.01, release: 0.4, cutoff: 5200 });
  tone(context, out, start, { freq: 987.77, gain: 0.055, attack: 0.008, release: 0.55, delay: 0.095, cutoff: 4800 });
  tone(context, out, start, { freq: 219.99, gain: 0.045, attack: 0.02, release: 0.4, cutoff: 900 });
}

/** Glissando descendant très doux : refus, sans agressivité. */
function error(context: AudioContext, out: AudioNode, start: number): void {
  tone(context, out, start, { freq: 196, to: 174.61, gain: 0.085, attack: 0.012, release: 0.26, cutoff: 1500 });
  tone(context, out, start, { freq: 98, gain: 0.05, attack: 0.015, release: 0.3, cutoff: 700 });
  breath(context, out, start, 0.09, 0.025, 800);
}

/** Arpège de cloches + nappe : un titre, une légende, une clôture. */
function trophy(context: AudioContext, out: AudioNode, start: number): void {
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((freq, index) => {
    const delay = index * 0.085;
    const pan = [-0.28, -0.09, 0.09, 0.28][index] ?? 0;
    tone(context, out, start, { freq, gain: 0.07 - index * 0.008, attack: 0.008, release: 0.9, delay, cutoff: 4600, pan });
    tone(context, out, start, { freq: freq * 2, gain: 0.014, attack: 0.01, release: 0.5, delay, cutoff: 6000 });
  });
  tone(context, out, start, { freq: 130.81, gain: 0.05, attack: 0.09, release: 1.1, cutoff: 700 });
  tone(context, out, start, { freq: 196, gain: 0.03, attack: 0.12, release: 1.2, cutoff: 900, detune: -4, pan: -0.35 });
  tone(context, out, start, { freq: 196, gain: 0.03, attack: 0.12, release: 1.2, cutoff: 900, detune: 5, pan: 0.35 });
  tone(context, out, start, { freq: 2093, gain: 0.012, attack: 0.35, release: 1.1, delay: 0.2, cutoff: 7200 });
}

export function playSfx(name: CsfSfx): void {
  if (typeof window === 'undefined' || !soundEnabled()) return;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (now - (lastPlayed[name] ?? 0) < SAME_SOUND_GAP_MS) return;

  const context = ensureContext();
  if (!context || !bus) return;
  lastPlayed[name] = now;

  const voice = context.createGain();
  voice.gain.value = LEVELS[name];
  voice.connect(bus);

  const start = context.currentTime + 0.002;
  switch (name) {
    case 'tap':
      tap(context, voice, start);
      break;
    case 'success':
      success(context, voice, start);
      break;
    case 'error':
      error(context, voice, start);
      break;
    case 'trophy':
      trophy(context, voice, start);
      break;
  }
}

/** Un retour de formulaire sonne selon sa nature. */
export function toastSfx(kind: 'ok' | 'error'): CsfSfx {
  return kind === 'ok' ? 'success' : 'error';
}

/** Sons autorisés sur un élément : `data-sfx` explicite, sinon mailloche. */
export function sfxForAttributes(dataSfx: string | null, isButton: boolean): CsfSfx | null {
  if (isCsfSfx(dataSfx)) return dataSfx;
  return isButton ? 'tap' : null;
}
