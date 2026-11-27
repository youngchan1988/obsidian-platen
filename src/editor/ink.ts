import { RangeSetBuilder, StateEffect, type Text } from '@codemirror/state';
import {
	Decoration,
	type DecorationSet,
	EditorView,
	ViewPlugin,
	type ViewUpdate,
} from '@codemirror/view';

/**
 * Rebuild ink everywhere now. Settings toggles produce no doc or viewport
 * change, so nothing else would announce them to the decorations.
 */
export const inkRefresh = StateEffect.define<null>();

/** Every editor this extension lives in, so refreshInk() can reach them. */
const liveViews = new Set<EditorView>();

/** Force an immediate ink rebuild in every live editor (settings toggles). */
export function refreshInk(): void {
	for (const view of liveViews) {
		if (view.composing) continue; // frozen; the commit rebuild picks it up
		view.dispatch({ effects: inkRefresh.of(null) });
	}
}

// ---------------------------------------------------------------------------
// Ink model — how much ink one keystroke leaves on the sheet
//
// The reference design shows worn-ribbon typewriter ink: each letter carries
// its own density and pressure, edges bleed softly into the paper, strikes
// sit a hair off their baseline, and now and then a letter doubles. Two
// ingredients mix into a wetness value v ∈ [0,1) per character:
//
//   charU — a content hash of (previous, this, next) codepoint. The same
//     text always takes the same ink, so typing, scrolling and reloading
//     never reshuffle what is already printed. An edit re-inks only the
//     struck neighbours whose context changed.
//   wave  — a dry/wet patch drifting along each line (~10-char blocks,
//     seeded by line number), so a line reads as ribbon tone, not noise.
//
// Roughly a third of the characters land close enough to the mean to stay
// bare (no span at all): the per-character spans are the expensive part,
// and a sheet where every letter is special looks wrong anyway.
// ---------------------------------------------------------------------------

/** Integer hash of three values — plain multiply rounds, no sin tricks. */
function hash3(a: number, b: number, c: number): number {
	let h = (a ^ 0x9e3779b9) >>> 0;
	h = Math.imul(h ^ (b + 0x85ebca6b), 0xc2b2ae35) >>> 0;
	h = Math.imul(h ^ (c + 0x27d4eb2f), 0x165667b1) >>> 0;
	h ^= h >>> 15;
	h = Math.imul(h, 0x2545f491) >>> 0;
	h ^= h >>> 13;
	return h >>> 0;
}

/** Deterministic pseudo-random in [0,1) from three integers. */
function hash01(a: number, b: number, c: number): number {
	return hash3(a, b, c) / 4294967296;
}

/** Chars per dry/wet patch along a line. */
const WAVE_BLOCK = 10;

function charWetness(prev: number, cp: number, next: number): number {
	return hash01(prev, cp, next);
}

function patchWetness(line: number, col: number): number {
	return hash01(0x51ed27, line, Math.floor(col / WAVE_BLOCK));
}

/** Coin flip independent of the two wetness streams. */
function coin(salt: number, cp: number, col: number): number {
	return hash01(0xc0ffee + salt, cp, col);
}

interface Strike {
	/** Ink density 0..1 — CSS `--platen-ink-a`. */
	a: number;
	/** Glyph outline width in px — CSS `--platen-ink-sw` (strike pressure). */
	sw: number;
	/** Misregistration x/y in px — CSS `--platen-ink-tx` / `--platen-ink-ty`. */
	tx: number;
	ty: number;
	/** Double-strike ghost — extra class `platen-ink-g`. */
	ghost: boolean;
}

const q2 = (x: number): number => Math.round(x * 100) / 100;
const quantTo = (x: number, step: number): number =>
	q2(Math.round(x / step) * step);

/**
 * Wetness → per-strike numbers. `null` means bare text: close enough to
 * the mean that no span is spent on it. CJK is read at ~16px on 1x screens
 * where dense glyphs turn to mush much sooner than Latin, so it gets a
 * narrower density range, thinner strokes, no ghost and almost no shift.
 */
function strikeFor(
	v: number,
	wide: boolean,
	cp: number,
	col: number,
): Strike | null {
	if (wide) {
		if (v < 0.45) return null;
		const t = (v - 0.45) / 0.55;
		return {
			a: quantTo(1 - 0.16 * t, 0.04),
			sw: t > 0.7 ? 0.2 : 0.1,
			tx: 0,
			ty: coin(4, cp, col) < 0.08 ? 0.1 : 0,
			ghost: false,
		};
	}
	if (v < 0.32) return null;
	const t = (v - 0.32) / 0.68;
	const cx = coin(1, cp, col);
	const cy = coin(2, cp, col);
	const sx = coin(3, cp, col);
	const sy = coin(4, cp, col);
	const offset = (c: number, far: number): number =>
		c < 0.15 ? 0.1 : c < far ? 0.2 : 0;
	return {
		a: quantTo(1 - 0.3 * t, 0.05),
		sw: t > 0.72 ? 0.32 : 0.2,
		tx: offset(cx, 0.19) * (sx < 0.5 ? -1 : 1),
		ty: cy < 0.15 ? (sy < 0.5 ? -0.1 : 0.1) : cy < 0.2 ? 0.2 : 0,
		ghost: coin(5, cp, col) < 0.12,
	};
}

/** One Decoration object per distinct strike, reused across rebuilds. */
const decoCache = new Map<string, Decoration>();

function inkDeco(s: Strike): Decoration {
	const key = `${s.a}|${s.sw}|${s.tx}|${s.ty}|${s.ghost ? 'g' : ''}`;
	const hit = decoCache.get(key);
	if (hit) return hit;
	if (decoCache.size > 3000) decoCache.clear();
	const deco = Decoration.mark({
		class: s.ghost ? 'platen-ink platen-ink-g' : 'platen-ink',
		attributes: {
			style:
				`--platen-ink-a:${s.a};` +
				`--platen-ink-sw:${s.sw}px;` +
				`--platen-ink-tx:${s.tx}px;` +
				`--platen-ink-ty:${s.ty}px`,
		},
	});
	decoCache.set(key, deco);
	return deco;
}

function isBlank(cp: number): boolean {
	return cp === 0x20 || cp === 0x09 || cp === 0xa0;
}

/** Combining marks, variation selectors, skin tones and ZWJ stay glued to
 * their base character — one strike covers the whole cluster. */
function isJoiner(cp: number): boolean {
	return (
		(cp >= 0x300 && cp <= 0x36f) ||
		(cp >= 0x1ab0 && cp <= 0x1aff) ||
		(cp >= 0x20d0 && cp <= 0x20ff) ||
		(cp >= 0xfe00 && cp <= 0xfe0f) ||
		cp === 0x200d ||
		(cp >= 0x1f3fb && cp <= 0x1f3ff)
	);
}

/** CJK and other wide scripts that render small and dense. */
function isWide(cp: number): boolean {
	return (
		(cp >= 0x2e80 && cp <= 0x9fff) || // CJK radicals, kana, unified ideographs
		(cp >= 0xac00 && cp <= 0xd7af) || // Hangul syllables
		(cp >= 0xf900 && cp <= 0xfaff) || // CJK compatibility ideographs
		(cp >= 0xfe30 && cp <= 0xfe4f) || // CJK compatibility forms
		(cp >= 0xff00 && cp <= 0xffef) || // fullwidth forms
		(cp >= 0x1f300 && cp <= 0x1faff) || // emoji
		cp >= 0x20000 // CJK extensions B and beyond
	);
}

function cpWidth(cp: number): number {
	return cp >= 0x10000 ? 2 : 1;
}

function peekCp(text: string, i: number): number {
	return text.codePointAt(i) ?? -1;
}

/** A strike indistinguishable from bare text must not cost a span. */
function isBare(s: Strike): boolean {
	return s.a === 1 && s.sw === 0.2 && s.tx === 0 && s.ty === 0 && !s.ghost;
}

/**
 * Ink decorations for the document range [from, to] — a pure function over
 * the document, exercisable without an editor. Characters are visited per
 * line, in order, so the range set builds without a sort.
 */
export function buildInkDecorations(
	doc: Text,
	from: number,
	to: number,
): DecorationSet {
	const builder = new RangeSetBuilder<Decoration>();
	if (to <= from) return builder.finish();
	const firstLine = doc.lineAt(from).number;
	const lastLine = doc.lineAt(to).number;
	// Context carries across line breaks: the first character of a line
	// takes its "previous" from the previous line's last character
	let prevTail = 0;

	for (let n = firstLine; n <= lastLine; n++) {
		const line = doc.line(n);
		const text = line.text;
		let i = 0;
		let prev = prevTail;
		while (i < text.length) {
			const start = i;
			const cp = peekCp(text, i);
			if (cp < 0) break;
			i += cpWidth(cp);
			// Absorb joiners — and one character across a ZWJ — so emoji
			// sequences and accented letters are struck once
			for (;;) {
				const nx = peekCp(text, i);
				if (nx < 0 || !isJoiner(nx)) break;
				i += cpWidth(nx);
				if (nx === 0x200d) {
					const after = peekCp(text, i);
					if (after >= 0) i += cpWidth(after);
				}
			}
			if (!isBlank(cp)) {
				const next = peekCp(text, i);
				const v =
					0.68 * charWetness(prev, cp, next) +
					0.32 * patchWetness(n, start);
				const strike = strikeFor(v, isWide(cp), cp, start);
				if (strike && !isBare(strike)) {
					builder.add(line.from + start, line.from + i, inkDeco(strike));
				}
			}
			prev = cp;
		}
		prevTail = prev;
	}
	return builder.finish();
}

/**
 * Per-character typewriter ink for the visible viewport. Reads
 * `enabled()` lazily so settings toggles apply at the next rebuild, and
 * freezes (instead of clearing) while an IME composition is in flight —
 * touching decorations mid-composition can abort the composition.
 */
export function inkBleed(enabled: () => boolean) {
	return ViewPlugin.fromClass(
		class {
			decorations: DecorationSet = Decoration.none;

			constructor(readonly view: EditorView) {
				liveViews.add(view);
				this.build();
			}

			update(update: ViewUpdate): void {
				if (
					update.transactions.some((tr) =>
						tr.effects.some((e) => e.is(inkRefresh)),
					)
				) {
					this.build();
					return;
				}
				if (update.docChanged) {
					if (this.view.composing) {
						// Composition: carry the printed sheet through the edit
						// untouched — the commit rebuild dresses it properly
						for (const tr of update.transactions) {
							if (tr.docChanged) {
								this.decorations = this.decorations.map(tr.changes);
							}
						}
						return;
					}
					this.build();
					return;
				}
				if (
					update.viewportChanged ||
					update.geometryChanged ||
					update.focusChanged
				) {
					this.build();
				}
			}

			destroy(): void {
				liveViews.delete(this.view);
			}

			private build(): void {
				if (!enabled() || this.view.composing) {
					this.decorations = Decoration.none;
					return;
				}
				// Only the sheet editor is dressed — never other panes
				if (!this.view.dom.closest('.platen-paper')) {
					this.decorations = Decoration.none;
					return;
				}
				const { from, to } = this.view.viewport;
				this.decorations = buildInkDecorations(
					this.view.state.doc,
					from,
					to,
				);
			}
		},
		{
			decorations: (v) => v.decorations,
		},
	);
}
