import type {RadioTrack} from '../types/cafe';

export interface RadioPlaybackCallbacks {
  onTimeUpdate: (currentTime: number, duration: number) => void;
  onEnded: () => void;
  onError: () => void;
}

/**
 * Visitor-triggered HTML5 MP3 audio player for UNMIND COFFEE CAFÉ RADIO.
 * Plays exclusively from the tracks loaded from `/assets/aistudio/ost_all_11_0139cceb.json`.
 */
class CafeRadioAudioPlayer {
  private audio: HTMLAudioElement | null = null;
  private currentUrl = '';
  private volume = 0.65;
  private callbacks: RadioPlaybackCallbacks | null = null;

  private ensureAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.audio) {
      this.audio = new Audio();
      this.audio.preload = 'none';
      this.audio.volume = this.volume;

      this.audio.addEventListener('timeupdate', () => {
        if (!this.audio) return;
        const dur = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
        this.callbacks?.onTimeUpdate(this.audio.currentTime || 0, dur);
      });

      this.audio.addEventListener('loadedmetadata', () => {
        if (!this.audio) return;
        const dur = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
        this.callbacks?.onTimeUpdate(this.audio.currentTime || 0, dur);
      });

      this.audio.addEventListener('ended', () => {
        this.callbacks?.onEnded();
      });

      this.audio.addEventListener('error', () => {
        this.callbacks?.onError();
      });
    }
    return this.audio;
  }

  public setCallbacks(callbacks: RadioPlaybackCallbacks) {
    this.callbacks = callbacks;
  }

  public setVolume(vol: number) {
    this.volume = Math.max(0, Math.min(1, vol));
    if (this.audio) {
      this.audio.volume = this.volume;
    }
  }

  public async playTrack(track: RadioTrack, restart = false): Promise<boolean> {
    const audio = this.ensureAudio();
    if (!audio) return false;

    if (this.currentUrl !== track.url) {
      this.currentUrl = track.url;
      audio.src = track.url;
      audio.currentTime = 0;
    } else if (restart) {
      audio.currentTime = 0;
    }

    audio.volume = this.volume;
    try {
      await audio.play();
      return true;
    } catch {
      return false;
    }
  }

  public pause() {
    if (this.audio && !this.audio.paused) {
      this.audio.pause();
    }
  }

  public seek(seconds: number) {
    const audio = this.ensureAudio();
    if (!audio) return;
    const clamped = Math.max(
      0,
      Number.isFinite(audio.duration) ? Math.min(audio.duration, seconds) : seconds
    );
    audio.currentTime = clamped;
    const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
    this.callbacks?.onTimeUpdate(clamped, dur);
  }

  public stop() {
    if (this.audio) {
      this.audio.pause();
      this.audio.currentTime = 0;
    }
  }
}

export const cafeRadioPlayer = new CafeRadioAudioPlayer();
