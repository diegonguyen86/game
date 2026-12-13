/**
 * Hệ thống âm thanh dùng gói tài nguyên CC0 (Kenney Interface Sounds & SoundSafari CC0 Music)
 * lưu cục bộ trong /audio/, tự động tương thích iOS/Android/Chrome.
 */
class SoundFX {
  constructor() {
    this.muted = false;
    this.bgmMuted = false;
    this.ctx = null;
    this.sfxCache = {};
    this.bgmAudio = null;
    this.bgmPlaying = false;
    this.files = {
      correct: "/audio/correct.wav",
      wrong: "/audio/wrong.wav",
      supply: "/audio/powerup.wav",
      trap: "/audio/trap.wav",
      click: "/audio/click.wav",
      notify: "/audio/notify.wav",
      victory: "/audio/victory.mp3"
    };
  }

  ensureCtx() {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== "undefined") {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
    this.preloadSfx();
    return this.ctx;
  }

  preloadSfx() {
    if (typeof Audio === "undefined") return;
    for (const [key, src] of Object.entries(this.files)) {
      if (!this.sfxCache[key]) {
        const a = new Audio(src);
        a.preload = "auto";
        this.sfxCache[key] = a;
      }
    }
  }

  playFile(key, volume = 0.55) {
    if (this.muted || typeof Audio === "undefined") return;
    const src = this.files[key];
    if (!src) return;
    try {
      const base = this.sfxCache[key];
      const clip = base ? base.cloneNode() : new Audio(src);
      clip.volume = volume;
      clip.play().catch(() => {});
    } catch {
      // Fallback nhẹ nếu trình duyệt chặn autoplay trước khi chạm
    }
  }

  startBgm() {
    if (this.muted || this.bgmMuted || typeof Audio === "undefined") return;
    if (!this.bgmAudio) {
      this.bgmAudio = new Audio("/audio/bgm-race.mp3");
      this.bgmAudio.loop = true;
      this.bgmAudio.volume = 0.28;
    }
    if (!this.bgmPlaying) {
      this.bgmAudio.play().then(() => {
        this.bgmPlaying = true;
      }).catch(() => {});
    }
  }

  pauseBgm() {
    if (this.bgmAudio) {
      this.bgmAudio.pause();
    }
    this.bgmPlaying = false;
  }

  stopBgm() {
    if (this.bgmAudio) {
      this.bgmAudio.pause();
      this.bgmAudio.currentTime = 0;
    }
    this.bgmPlaying = false;
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.muted) {
      this.pauseBgm();
    }
    return this.muted;
  }

  playClick() {
    this.playFile("click", 0.35);
  }

  playNotify() {
    this.playFile("notify", 0.45);
  }

  playCorrect() {
    this.playFile("correct", 0.6);
  }

  playWrong() {
    this.playFile("wrong", 0.5);
  }

  playSupply() {
    this.playFile("supply", 0.6);
  }

  playTrap() {
    this.playFile("trap", 0.55);
  }

  playVictory() {
    this.stopBgm();
    this.playFile("victory", 0.7);
  }
}

window.soundFX = new SoundFX();
