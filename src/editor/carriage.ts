import type { EditorView } from '@codemirror/view';
import type { Editor } from 'obsidian';

/**
 * The CodeMirror 6 view behind an Obsidian editor. `cm` is not part of the
 * public API typings but is present at runtime; this is the standard access
 * path used by editor-focused plugins.
 */
function getCMView(editor: Editor): EditorView | null {
	return (editor as unknown as { cm?: EditorView }).cm ?? null;
}

export interface CarriageHooks {
	/** Called on every keydown in the editor, before the visual strike. */
	onKeyDown?: (event: KeyboardEvent) => void;
	/** Called when an IME composition is committed (text stamped on the sheet). */
	onCommit?: () => void;
}

/**
 * Typewriter carriage overlay: a metal rod spanning the sheet, a capsule
 * slider that glides to the caret, and a type hammer that strikes on
 * every keystroke. The overlay is purely decorative (pointer-events: none)
 * and repositions from CodeMirror caret coordinates.
 */
export class Carriage {
	private host: HTMLElement | null = null;
	private root: HTMLElement | null = null;
	private lampCone: HTMLElement | null = null;
	private capsule: HTMLElement | null = null;
	private hammer: HTMLElement | null = null;
	private editor: Editor | null = null;
	private hooks: CarriageHooks | null = null;
	private rafId = 0;
	private pendingUpdate = false;
	private hammerTimer = 0;
	private typingTimer = 0;

	/** Attach the carriage to an editor host element. */
	mount(host: HTMLElement, editor: Editor, hooks?: CarriageHooks): void {
		this.host = host;
		this.editor = editor;
		this.hooks = hooks ?? null;

		const root = host.createDiv('platen-carriage');
		// The lamp veil paints the darkness around the fan window, above
		// the text; rod/capsule/hammer sit on top of it
		this.lampCone = root.createDiv('platen-lamp-cone');
		root.createDiv('platen-rod platen-rod-main');
		root.createDiv('platen-rod platen-rod-cap-left');
		root.createDiv('platen-rod platen-rod-cap-right');
		const capsule = root.createDiv('platen-capsule');
		const dots = capsule.createDiv('platen-capsule-dots');
		dots.createDiv('platen-dot platen-dot-a');
		dots.createDiv('platen-dot platen-dot-b');
		dots.createDiv('platen-dot platen-dot-c');
		// Trough lamp seated on the capsule top where the stem enters — dark
		// when unlit, glowing warm in night mode (reference design)
		capsule.createDiv('platen-lamp-bar');
		const hammer = root.createDiv('platen-hammer');
		hammer.createDiv('platen-hammer-head');

		this.root = root;
		this.capsule = capsule;
		this.hammer = hammer;

		const cm = getCMView(editor);
		if (!cm) return;
		const contentDOM = cm.contentDOM;
		contentDOM.addEventListener('keydown', this.onKeyDown);
		contentDOM.addEventListener('input', this.onInput);
		contentDOM.addEventListener('compositionend', this.onCompositionEnd);
		cm.scrollDOM.addEventListener('scroll', this.onScroll);
		window.addEventListener('resize', this.onScroll);
		document.addEventListener('selectionchange', this.onScroll);

		this.requestUpdate();
		// CM6 may not have finished measuring (or loading the document) when
		// we mount; re-sync a few times while the workspace settles
		window.setTimeout(() => this.requestUpdate(), 150);
		window.setTimeout(() => this.requestUpdate(), 400);
		window.setTimeout(() => this.requestUpdate(), 1200);
	}

	/** Remove the overlay and all listeners. */
	unmount(): void {
		if (this.rafId) {
			window.cancelAnimationFrame(this.rafId);
			this.rafId = 0;
		}
		if (this.hammerTimer) {
			window.clearTimeout(this.hammerTimer);
			this.hammerTimer = 0;
		}
		if (this.typingTimer) {
			window.clearTimeout(this.typingTimer);
			this.typingTimer = 0;
		}
		if (this.editor) {
			const cm = getCMView(this.editor);
			if (cm) {
			cm.contentDOM.removeEventListener('keydown', this.onKeyDown);
			cm.contentDOM.removeEventListener('input', this.onInput);
			cm.contentDOM.removeEventListener('compositionend', this.onCompositionEnd);
				cm.scrollDOM.removeEventListener('scroll', this.onScroll);
			}
			this.editor = null;
		}
		window.removeEventListener('resize', this.onScroll);
		document.removeEventListener('selectionchange', this.onScroll);
		this.root?.remove();
		this.root = null;
		this.lampCone = null;
		this.capsule = null;
		this.hammer = null;
		this.host = null;
		this.hooks = null;
	}

	/** Schedule a caret position update on the next animation frame. */
	requestUpdate(): void {
		if (this.pendingUpdate || !this.root) return;
		this.pendingUpdate = true;
		this.rafId = window.requestAnimationFrame(() => {
			this.rafId = 0;
			this.pendingUpdate = false;
			this.update();
		});
	}

	private update(): void {
		const host = this.host;
		const root = this.root;
		const capsule = this.capsule;
		if (!host || !root || !capsule || !host.isConnected || !this.editor) {
			return;
		}
		const cm = getCMView(this.editor);
		if (!cm) return;
		const rect = cm.coordsAtPos(cm.state.selection.main.head);
		const hostRect = host.getBoundingClientRect();
		if (
			!rect ||
			rect.bottom < hostRect.top ||
			rect.top > hostRect.bottom ||
			rect.bottom - hostRect.top < 0
		) {
			// Caret outside the visible area (or metrics not ready)
			root.addClass('platen-carriage-hidden');
			return;
		}
		root.removeClass('platen-carriage-hidden');
		const x = rect.left - hostRect.left;
		const baseline = rect.bottom - hostRect.top;
		// 48px below the line box: the hammer head clears the text, a long
		// stem shows above the capsule (reference proportions), and the
		// stem's lower third stays housed inside the capsule (z-index).
		const rodY = Math.round(baseline + 48);
		root.style.setProperty('--platen-rod-y', `${rodY}px`);
		// Lamp emanates from the rod/capsule center and fans upward (the
		// veil's clear inner radius keeps the lit plateau hugging the hammer
		// head, matching the reference origin)
		const width = host.clientWidth;
		// Capsule center: keep the whole 64px slider on the sheet
		const clampedX = Math.min(Math.max(x, 36), Math.max(width - 36, 36));
		root.style.setProperty('--platen-lamp-x', `${Math.round(clampedX)}px`);
		root.style.setProperty('--platen-lamp-y', `${rodY}px`);
		capsule.style.left = `${Math.round(clampedX)}px`;
		if (this.hammer) {
			this.hammer.style.left = `${Math.round(clampedX)}px`;
		}
	}

	/** Trigger the hammer strike animation. */
	strike(): void {
		const hammer = this.hammer;
		if (!hammer) return;
		hammer.addClass('is-striking');
		if (this.hammerTimer) {
			window.clearTimeout(this.hammerTimer);
		}
		this.hammerTimer = window.setTimeout(() => {
			hammer.removeClass('is-striking');
			this.hammerTimer = 0;
		}, 140);
		this.requestUpdate();
	}

	/**
	 * Typing indicator: light the first status dot orange while keys are
	 * arriving, back to green after a short pause. Every keydown (including
	 * IME composition keys and auto-repeats) refreshes the pause window, so
	 * the dot stays orange for as long as typing continues.
	 */
	private markTyping(): void {
		if (!this.root) return;
		this.root.addClass('is-typing');
		if (this.typingTimer) {
			window.clearTimeout(this.typingTimer);
		}
		this.typingTimer = window.setTimeout(() => {
			this.typingTimer = 0;
			this.root?.removeClass('is-typing');
		}, 800);
	}

	private onKeyDown = (event: KeyboardEvent): void => {
		this.markTyping();
		this.hooks?.onKeyDown?.(event);
		// Skip synthetic repeats for the visual strike to keep it crisp
		if (event.isComposing || event.repeat) {
			this.requestUpdate();
			return;
		}
		this.strike();
	};

	private onInput = (): void => {
		this.requestUpdate();
	};

	private onCompositionEnd = (event: CompositionEvent): void => {
		// During composition every keydown reports isComposing, so the hammer
		// stays silent; the commit itself arrives only as compositionend.
		// Empty data means the composition was cancelled (Esc) — nothing was
		// stamped on the sheet, so the hammer stays down.
		if (!event.data) {
			this.requestUpdate();
			return;
		}
		this.markTyping();
		this.hooks?.onCommit?.();
		this.strike();
	};

	private onScroll = (): void => {
		this.requestUpdate();
	};
}
