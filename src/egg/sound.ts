/** Every noise of the show, made on the spot. Silent until the visitor asks. */

type Name = 'wake' | 'crumble' | 'flip' | 'whirl' | 'stomp' | 'rise' | 'zap' | 'hit' | 'error' | 'burst' | 'home';

interface Voice {
  wave: OscillatorType | 'noise';
  /** Pitches in hertz, played one after another. */
  notes: number[];
  /** Seconds in all. */
  length: number;
  level: number;
  /** Where each note slides to, as a factor of its pitch. */
  slide?: number;
}

const VOICES: Record<Name, Voice> = {
  wake: { wave: 'square', notes: [440, 660, 880, 1320], length: 0.45, level: 0.07 },
  crumble: { wave: 'noise', notes: [900], length: 1.4, level: 0.12, slide: 0.2 },
  flip: { wave: 'sawtooth', notes: [180], length: 0.6, level: 0.07, slide: 4 },
  whirl: { wave: 'sine', notes: [120], length: 2.6, level: 0.12, slide: 7 },
  stomp: { wave: 'sine', notes: [90], length: 0.3, level: 0.35, slide: 0.4 },
  rise: { wave: 'triangle', notes: [130, 196, 262, 392, 523], length: 2.2, level: 0.12 },
  zap: { wave: 'sawtooth', notes: [1400], length: 0.14, level: 0.05, slide: 0.15 },
  hit: { wave: 'noise', notes: [2400], length: 0.12, level: 0.09, slide: 0.4 },
  error: { wave: 'square', notes: [220, 165, 110], length: 0.8, level: 0.09 },
  burst: { wave: 'noise', notes: [3000], length: 1.1, level: 0.22, slide: 0.05 },
  home: { wave: 'triangle', notes: [523, 659, 784, 1047, 1319], length: 1.3, level: 0.09 },
};

export class Sound {
  private audio: AudioContext | null = null;
  private noise: AudioBuffer | null = null;
  on = false;

  /** Call from a click, or the browser will keep it quiet. */
  toggle(): boolean {
    this.on = !this.on;
    if (this.on) {
      this.audio ??= new AudioContext();
      void this.audio.resume();
    } else {
      void this.audio?.suspend();
    }
    return this.on;
  }

  play(name: Name): void {
    const audio = this.audio;
    if (!this.on || !audio) return;
    const voice = VOICES[name];
    const each = voice.length / voice.notes.length;
    voice.notes.forEach((note, i) => {
      const start = audio.currentTime + i * each;
      const gain = audio.createGain();
      gain.gain.setValueAtTime(voice.level, start);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + each);
      gain.connect(audio.destination);
      let source: AudioScheduledSourceNode;
      let pitch: AudioParam;
      if (voice.wave === 'noise') {
        const player = audio.createBufferSource();
        player.buffer = this.hiss(audio);
        player.loop = true;
        const filter = audio.createBiquadFilter();
        filter.type = 'lowpass';
        player.connect(filter).connect(gain);
        source = player;
        pitch = filter.frequency;
      } else {
        const tone = audio.createOscillator();
        tone.type = voice.wave;
        tone.connect(gain);
        source = tone;
        pitch = tone.frequency;
      }
      pitch.setValueAtTime(note, start);
      if (voice.slide) pitch.exponentialRampToValueAtTime(note * voice.slide, start + each);
      source.start(start);
      source.stop(start + each);
    });
  }

  private hiss(audio: AudioContext): AudioBuffer {
    if (!this.noise) {
      this.noise = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
      const data = this.noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    return this.noise;
  }

  close(): void {
    void this.audio?.close();
    this.audio = null;
    this.on = false;
  }
}
