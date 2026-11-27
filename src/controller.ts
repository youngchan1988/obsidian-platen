import { AudioEngine } from './audio/engine';
import { MarkdownView, Notice } from 'obsidian';
import { Carriage } from './editor/carriage';
import { inkBleed, refreshInk } from './editor/ink';
import { typewriterScroll } from './editor/scroll';
import { caretTracker } from './editor/tracker';
import type PlatenPlugin from './main';

/**
 * Everything Zen takes off the screen — the same list as the Zen rules at the
 * end of styles.css. Keep the two in step.
 */
const ZEN_CHROME = [
	'.workspace-ribbon',
	'.workspace-split.mod-left-split',
	'.workspace-split.mod-right-split',
	'.workspace-tab-header-container',
	'.view-header',
	'.status-bar',
	'.titlebar',
].join(', ');

/**
 * Orchestrates the Platen experience: tracks the active markdown editor,
 * applies DOM state, and owns the per-editor overlays. Feature modules
 * (paper, carriage, scroll, ink, audio, lamplight, zen) plug in here phase by
 * phase; `applySettings` is the single entry point for live reconfiguration.
 */
export class PlatenController {
	private plugin: PlatenPlugin;
	private carriage = new Carriage();
	private audio = new AudioEngine();
	private activeContentEl: HTMLElement | null = null;
	private statusItem: HTMLElement | null = null;
	private counterRaf = 0;
	private resyncTimer = 0;
	/** Zen mode. Session state on purpose — a restart must never come back fullscreen. */
	private zen = false;
	/** True while an exit Zen asked for is still in flight (see the fullscreenchange hook). */
	private zenExitPending = false;
	/** The document was fullscreen going into the last fullscreenchange. */
	private docWasFullscreen = false;
	/** Ink state the decorations were last built with; null until first apply. */
	private inkApplied: boolean | null = null;

	constructor(plugin: PlatenPlugin) {
		this.plugin = plugin;
	}

	load(): void {
		this.plugin.registerEditorExtension(
			typewriterScroll(() => this.scrollAnchorFraction()),
		);
		this.plugin.registerEditorExtension(
			caretTracker(() => this.carriage.requestUpdate()),
		);
		this.plugin.registerEditorExtension(
			inkBleed(() => this.plugin.settings.enabled && this.plugin.settings.inkBleed),
		);
		this.statusItem = this.plugin.addStatusBarItem();
		// The document can leave fullscreen without the Zen toggle (Esc, a
		// system gesture). Zen ends with it so the chrome always comes back
		// together with the window — unless the exit is one Zen asked for
		// itself, in which case Zen may have been switched back on midway
		// and the request is simply re-issued.
		this.plugin.registerDomEvent(document, 'fullscreenchange', () => {
			if (document.fullscreenElement) {
				// Just entered. Zen's own request only needs following up when
				// Zen was switched off before it landed; anything else that went
				// fullscreen (a video in a note) is not Zen's business
				if (this.isZenFullscreen() && !this.zen) this.exitZenFullscreen();
			} else if (this.docWasFullscreen) {
				// Just left the fullscreen Zen put up
				const askedDown = this.zenExitPending;
				this.zenExitPending = false;
				if (this.zen) {
					if (askedDown) this.enterZenFullscreen();
					else this.setZen(false);
				}
			}
			this.docWasFullscreen = this.isZenFullscreen();
		});
		this.plugin.registerEvent(
			this.plugin.app.workspace.on('editor-change', () =>
				this.scheduleCounter(),
			),
		);
		this.plugin.registerEvent(
			this.plugin.app.workspace.on('file-open', () => {
				this.syncActiveEditor();
				this.scheduleResync();
				this.scheduleCounter();
				this.carriage.requestUpdate();
			}),
		);
		// Deleting the active note (or closing its tab) destroys the leaf and
		// reveals a neighbour; the transition events can fire mid-teardown
		// with no markdown view reported, so a debounced re-sync re-checks
		// once the workspace settles. The vault 'delete' hook covers flows
		// where no workspace event fires at all.
		this.plugin.registerEvent(
			this.plugin.app.workspace.on('active-leaf-change', () => {
				this.syncActiveEditor();
				this.scheduleResync();
				this.scheduleCounter();
			}),
		);
		this.plugin.registerEvent(
			this.plugin.app.workspace.on('layout-change', () => {
				this.syncActiveEditor();
				this.scheduleResync();
			}),
		);
		this.plugin.registerEvent(
			this.plugin.app.vault.on('delete', () => this.scheduleResync()),
		);
		this.applySettings();
		// The initial doc load produces no editor-change; re-sync once settled
		window.setTimeout(() => this.scheduleCounter(), 400);
		window.setTimeout(() => this.scheduleCounter(), 1200);
	}

	/** Vertical caret anchor as a viewport fraction, 0 when disabled. */
	scrollAnchorFraction(): number {
		return this.plugin.settings.enabled
			? this.plugin.settings.scrollAnchor / 100
			: 0;
	}

	unload(): void {
		if (this.counterRaf) {
			window.cancelAnimationFrame(this.counterRaf);
			this.counterRaf = 0;
		}
		if (this.resyncTimer) {
			window.clearTimeout(this.resyncTimer);
			this.resyncTimer = 0;
		}
		this.statusItem?.setText('');
		this.detachPaper();
		this.zen = false;
		this.applyZen();
		document.body.removeClass('platen-mode', 'platen-lamp');
	}

	/** Strike animation hook for the audio/keystroke path. */
	strike(): void {
		this.carriage.strike();
	}

	toggleEnabled(): void {
		this.plugin.settings.enabled = !this.plugin.settings.enabled;
		void this.plugin.saveSettings();
		new Notice(this.plugin.settings.enabled ? 'Platen on' : 'Platen off');
	}

	toggleLamplight(): void {
		this.plugin.settings.lampEnabled = !this.plugin.settings.lampEnabled;
		void this.plugin.saveSettings();
		new Notice(this.plugin.settings.lampEnabled ? 'Lamplight on' : 'Lamplight off');
	}

	isZen(): boolean {
		return this.zen;
	}

	toggleZen(): void {
		this.setZen(!this.zen);
	}

	/**
	 * Zen mode: the window goes fullscreen and every piece of chrome except
	 * the sheet disappears (see the Zen rules in styles.css). Hiding is a
	 * body class and nothing else, so no sidebar is collapsed or resized
	 * behind the scenes — they return exactly as they were. Independent of
	 * typewriter mode, and never saved: it is a place you sit, not a setting.
	 */
	setZen(on: boolean): void {
		if (on === this.zen) return;
		this.zen = on;
		this.applyZen();
		new Notice(on ? 'Zen on' : 'Zen off');
	}

	/** Bring the body class and the window's fullscreen in line with `zen`. */
	private applyZen(): void {
		document.body.toggleClass('platen-zen', this.zen);
		if (!this.zen) {
			this.exitZenFullscreen();
			return;
		}
		this.focusSheet();
		this.enterZenFullscreen();
	}

	/**
	 * Focus may be sitting on a piece of chrome that is about to vanish (the
	 * search pane, a sidebar tab), where keystrokes would go nowhere visible.
	 * Hand it to the main pane instead, the way Obsidian does when a sidebar
	 * collapses on a focused element.
	 */
	private focusSheet(): void {
		const focused = document.activeElement;
		if (!focused || !focused.closest(ZEN_CHROME)) return;
		const workspace = this.plugin.app.workspace;
		const leaf = workspace.getMostRecentLeaf(workspace.rootSplit);
		if (leaf) workspace.setActiveLeaf(leaf, { focus: true });
	}

	/**
	 * Ask for the document to go fullscreen. It is the standard Fullscreen
	 * API, so it needs a recent user gesture (a hotkey or click is one) and
	 * is missing on phones; a refusal or an absent API simply leaves Zen
	 * chrome-only, and the toggle keeps working either way.
	 */
	private enterZenFullscreen(): void {
		const root = document.documentElement;
		if (typeof root.requestFullscreen !== 'function') return;
		// Already fullscreen is not ours to re-request. While a previous exit
		// is still in flight the document reports fullscreen too — its
		// fullscreenchange handler re-issues this request once it lands.
		if (document.fullscreenElement) return;
		root.requestFullscreen().catch(() => undefined);
	}

	/** Leave the fullscreen Zen asked for. Anything else that is fullscreen
	 * (a video in a note, say) is not Zen's to close. */
	private exitZenFullscreen(): void {
		if (!this.isZenFullscreen()) return;
		this.zenExitPending = true;
		document.exitFullscreen().catch(() => {
			this.zenExitPending = false;
		});
	}

	/** Zen only ever fullscreens the document element. */
	private isZenFullscreen(): boolean {
		return document.fullscreenElement === document.documentElement;
	}

	/** Re-apply all settings to the DOM; called on every settings change. */
	applySettings(): void {
		this.syncBody();
		this.syncActiveEditor();
		const inkOn = this.plugin.settings.enabled && this.plugin.settings.inkBleed;
		if (this.inkApplied !== inkOn) {
			this.inkApplied = inkOn;
			// The ink toggle is invisible to CM6 — no doc or viewport change
			// announces it — so the decorations must be rebuilt by hand
			refreshInk();
		}
		const { soundEnabled, soundVolume, lampIntensity, lampSpread, lampReach } =
			this.plugin.settings;
		this.audio.setVolume(soundEnabled ? soundVolume : 0);
		const body = document.body;
		body.style.setProperty('--platen-lamp-intensity', String(lampIntensity));
		body.style.setProperty('--platen-lamp-spread', `${lampSpread}deg`);
		body.style.setProperty('--platen-lamp-reach-pct', String(lampReach / 100));
		this.scheduleCounter();
	}

	private syncBody(): void {
		const { enabled, lampEnabled } = this.plugin.settings;
		document.body.toggleClass('platen-mode', enabled);
		document.body.toggleClass('platen-lamp', enabled && lampEnabled);
	}

	/** Merge bursts of editor changes into one status bar repaint. */
	private scheduleCounter(): void {
		if (this.counterRaf || !this.statusItem) return;
		this.counterRaf = window.requestAnimationFrame(() => {
			this.counterRaf = 0;
			this.updateCounter();
		});
	}

	/** Re-check the active editor once workspace transitions settle. */
	private scheduleResync(): void {
		if (this.resyncTimer) window.clearTimeout(this.resyncTimer);
		this.resyncTimer = window.setTimeout(() => {
			this.resyncTimer = 0;
			this.syncActiveEditor();
		}, 300);
	}

	private updateCounter(): void {
		if (!this.statusItem) return;
		const view = this.plugin.app.workspace.getActiveViewOfType(MarkdownView);
		if (!view || !this.plugin.settings.enabled) {
			this.statusItem.setText('');
			return;
		}
		const count = view.editor.getValue().length;
		const goal = this.plugin.settings.charGoal;
		const fmt = (n: number): string =>
			n.toLocaleString('en-US').replace(/,/g, ' ');
		this.statusItem.setText(
			goal > 0 ? `${fmt(count)} / ${fmt(goal)}` : `${fmt(count)} chars`,
		);
	}

	/** Attach the paper surface to the active markdown editor, or detach when off. */
	private syncActiveEditor(): void {
		if (!this.plugin.settings.enabled) {
			this.detachPaper();
			return;
		}
		const view = this.plugin.app.workspace.getActiveViewOfType(MarkdownView);
		const contentEl = view?.contentEl ?? null;
		if (contentEl === this.activeContentEl) {
			this.applyPaperStyle();
			return;
		}
		this.detachPaper();
		if (contentEl && view) {
			this.activeContentEl = contentEl;
			contentEl.addClass('platen-paper');
			this.applyPaperStyle();
			this.carriage.mount(contentEl, view.editor, {
				onKeyDown: (event) => {
					const { enabled, soundEnabled } = this.plugin.settings;
					if (enabled && soundEnabled) {
						this.audio.routeKey(event);
					}
				},
				onCommit: () => {
					const { enabled, soundEnabled } = this.plugin.settings;
					if (enabled && soundEnabled) {
						this.audio.commit();
					}
				},
			});
		}
	}

	private applyPaperStyle(): void {
		if (this.activeContentEl) {
			this.activeContentEl.dataset.paperStyle = this.plugin.settings.paperStyle;
			this.activeContentEl.dataset.capsuleStyle =
				this.plugin.settings.capsuleStyle;
			this.activeContentEl.dataset.ink = String(
				this.plugin.settings.enabled && this.plugin.settings.inkBleed,
			);
		}
	}

	private detachPaper(): void {
		this.carriage.unmount();
		if (this.activeContentEl) {
			this.activeContentEl.removeClass('platen-paper');
			delete this.activeContentEl.dataset.paperStyle;
			delete this.activeContentEl.dataset.ink;
			this.activeContentEl = null;
		}
		// Rebuild in every live editor: the editor that just lost the paper
		// (and any stale split panes) drops its ink spans via the scope guard
		refreshInk();
	}
}
