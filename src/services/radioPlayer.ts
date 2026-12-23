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
  private pendingSeekSeconds: number | null = null;
  private callbacks: RadioPlaybackCallbacks | null = null;

  private applyPendingSeek(audio: HTMLAudioElement) {
    if (this.pendingSeekSeconds === null) return;
    if (audio.readyState < 1) return;
    const clamped = Math.max(
      0,
      Number.isFinite(audio.duration)
        ? Math.min(audio.duration, this.pendingSeekSeconds)
        : this.pendingSeekSeconds
    );
    this.pendingSeekSeconds = null;
    try {
      audio.currentTime = clamped;
    } catch {
      // Ignore if browser rejects seek before buffered range is ready
    }
  }

  private ensureAudio(): HTMLAudioElement | null {
    if (typeof window === 'undefined') return null;
    if (!this.audio) {
      this.audio = new Audio();
      this.audio.preload = 'none';
      this.audio.volume = this.volume;

      this.audio.addEventListener('timeupdate', () => {
        if (!this.audio) return;
        if (this.pendingSeekSeconds !== null && this.audio.readyState < 1) return;
        const dur = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
        this.callbacks?.onTimeUpdate(this.audio.currentTime || 0, dur);
      });

      this.audio.addEventListener('loadedmetadata', () => {
        if (!this.audio) return;
        this.applyPendingSeek(this.audio);
        const dur = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
        this.callbacks?.onTimeUpdate(this.audio.currentTime || 0, dur);
      });

      this.audio.addEventListener('canplay', () => {
        if (!this.audio) return;
        if (this.pendingSeekSeconds !== null) {
          this.applyPendingSeek(this.audio);
          const dur = Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
          this.callbacks?.onTimeUpdate(this.audio.currentTime || 0, dur);
        }
      });

      this.audio.addEventListener('seeked', () => {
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
      if (this.pendingSeekSeconds === null) {
        audio.currentTime = 0;
      }
    } else if (restart) {
      this.pendingSeekSeconds = null;
      audio.currentTime = 0;
    }

    audio.volume = this.volume;
    try {
      await audio.play();
      if (this.pendingSeekSeconds !== null && audio.readyState >= 1) {
        this.applyPendingSeek(audio);
      }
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

  public async seek(
    seconds: number,
    track?: RadioTrack,
    autoPlay = false
  ): Promise<boolean> {
    const audio = this.ensureAudio();
    if (!audio) return false;

    const target = Math.max(0, Number.isFinite(seconds) ? seconds : 0);

    if (track && this.currentUrl !== track.url) {
      this.currentUrl = track.url;
      audio.src = track.url;
      this.pendingSeekSeconds = target;
      const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
      this.callbacks?.onTimeUpdate(target, dur);
      if (autoPlay) {
        audio.volume = this.volume;
        try {
          await audio.play();
          if (audio.readyState >= 1) {
            this.applyPendingSeek(audio);
          }
          return true;
        } catch {
          return false;
        }
      }
      audio.load();
      return !audio.paused;
    }

    const clamped = Number.isFinite(audio.duration)
      ? Math.min(audio.duration, target)
      : target;

    if (audio.readyState >= 1) {
      this.pendingSeekSeconds = null;
      try {
        audio.currentTime = clamped;
      } catch {
        this.pendingSeekSeconds = clamped;
      }
    } else {
      this.pendingSeekSeconds = clamped;
      if (track && !audio.src) {
        audio.src = track.url;
        this.currentUrl = track.url;
      }
      if (!autoPlay) {
        audio.load();
      }
    }

    const dur = Number.isFinite(audio.duration) ? audio.duration : 0;
    this.callbacks?.onTimeUpdate(clamped, dur);

    if (autoPlay) {
      audio.volume = this.volume;
      try {
        await audio.play();
        if (this.pendingSeekSeconds !== null && audio.readyState >= 1) {
          this.applyPendingSeek(audio);
        }
        return true;
      } catch {
        return false;
      }
    }

    return !audio.paused;
  }

  public stop() {
    this.pendingSeekSeconds = null;
    if (this.audio) {
      this.audio.pause();
      this.audio.currentTime = 0;
    }
  }
}

export const cafeRadioPlayer = new CafeRadioAudioPlayer();
