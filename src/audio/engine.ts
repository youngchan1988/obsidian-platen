import { makeNoiseBuffer, playDing, playStrike, playZip } from './synth';

/** Keys that produce a strike, mapped roughly by keyboard geography. */
const ROW_TOP = 'QWERTYUIOP';
const ROW_HOME = 'ASDFGHJKL';
const ROW_BOTTOM = 'ZXCVBNM';
const PUNCT_CODES = new Set([
	'Backquote',
	'Minus',
	'Equal',
	'BracketLeft',
	'BracketRight',
	'Backslash',
	'Semicolon',
	'Quote',
	'Comma',
	'Period',
	'Slash',
]);

const SILENT_CODES = new Set([
	'Tab',
	'CapsLock',
	'ShiftLeft',
	'ShiftRight',
	'ControlLeft',
	'ControlRight',
	'AltLeft',
	'AltRight',
	'MetaLeft',
	'MetaRight',
	'Escape',
]);

/** Rough stereo position of a key on a physical keyboard, -1 left … 1 right. */
export function codeToPan(code: string): number {
	if (code.startsWith('Key')) {
		const ch = code.slice(3);
		const top = ROW_TOP.indexOf(ch);
		if (top >= 0) return (top / (ROW_TOP.length - 1)) * 1.8 - 0.9;
		const home = ROW_HOME.indexOf(ch);
		if (home >= 0) return (home / (ROW_HOME.length - 1)) * 1.7 - 0.85;
		const bottom = ROW_BOTTOM.indexOf(ch);
		if (bottom >= 0) return (bottom / (ROW_BOTTOM.length - 1)) * 1.4 - 0.7;
		return 0;
	}
	if (code.startsWith('Digit')) {
		const digit = Number(code.slice(5));
		if (!Number.isNaN(digit)) return (digit / 9) * 1.8 - 0.9;
	}
	if (code === 'Enter' || code === 'Backspace' || code === 'Delete') return 0.85;
	return 0;
}

/**
 * Owns the shared AudioContext and routes keystrokes to synthesized voices.
 * The context is created lazily on the first audible keystroke (a user
 * gesture), satisfying browser autoplay policies.
 */
export class AudioEngine {
	private ctx: AudioContext | null = null;
	private master: GainNode | null = null;
	private noise: AudioBuffer | null = null;
	private volume = 0.7;

	setVolume(volume: number): void {
		this.volume = volume;
		if (this.master) {
			this.master.gain.value = volume;
		}
	}

	private ensure(): AudioContext | null {
		if (!this.ctx) {
			const Ctor = window.AudioContext;
			if (!Ctor) return null;
			this.ctx = new Ctor();
			this.master = this.ctx.createGain();
			this.master.gain.value = this.volume;
			this.master.connect(this.ctx.destination);
			this.noise = makeNoiseBuffer(this.ctx);
		}
		if (this.ctx.state === 'suspended') {
			void this.ctx.resume();
		}
		return this.ctx;
	}

	strike(pan: number): void {
		const ctx = this.ensure();
		if (!ctx || !this.master || !this.noise) return;
		playStrike(ctx, this.noise, this.master, {
			pan,
			freq: 2400 + Math.random() * 600,
			gain: 0.5,
			decay: 0.07,
			thumpFreq: 110,
			thumpGain: 0.25,
		});
	}

	space(pan = 0): void {
		const ctx = this.ensure();
		if (!ctx || !this.master || !this.noise) return;
		playStrike(ctx, this.noise, this.master, {
			pan,
			freq: 700,
			gain: 0.6,
			decay: 0.09,
			thumpFreq: 75,
			thumpGain: 0.45,
		});
	}

	backspace(pan = 0.85): void {
		const ctx = this.ensure();
		if (!ctx || !this.master || !this.noise) return;
		playStrike(ctx, this.noise, this.master, {
			pan,
			freq: 1700,
			gain: 0.35,
			decay: 0.05,
			thumpFreq: 90,
			thumpGain: 0.15,
		});
	}

	/**
	 * Stamp sound for IME commits: the committed phrase arrives via
	 * compositionend, and its keydowns are swallowed by the IME, so no
	 * usable keystroke event ever reaches routeKey.
	 */
	commit(): void {
		this.strike(0);
	}

	ding(): void {
		const ctx = this.ensure();
		if (!ctx || !this.master) return;
		playDing(ctx, this.master, 0.85);
	}

	zip(): void {
		const ctx = this.ensure();
		if (!ctx || !this.master || !this.noise) return;
		playZip(ctx, this.noise, this.master);
	}

	/** Route one keydown event to the matching voice. */
	routeKey(event: KeyboardEvent): void {
		// IME composition: 'Process' is the standard key during composition;
		// isComposing catches the same window in all browsers.
		if (event.isComposing || event.key === 'Process') return;
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		const { code } = event;
		if (SILENT_CODES.has(code)) return;
		switch (code) {
			case 'Enter':
				this.ding();
				this.zip();
				return;
			case 'Space':
				this.space(codeToPan(code));
				return;
			case 'Backspace':
			case 'Delete':
				this.backspace();
				return;
			default:
				break;
		}
		const isChar =
			code.startsWith('Key') ||
			code.startsWith('Digit') ||
			code.startsWith('Numpad') ||
			PUNCT_CODES.has(code);
		if (isChar) {
			this.strike(codeToPan(code));
		}
	}
}
