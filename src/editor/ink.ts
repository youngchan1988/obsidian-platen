import { Decoration, EditorView, ViewPlugin } from '@codemirror/view';
import type { DecorationSet } from '@codemirror/view';
import type { ViewUpdate } from '@codemirror/view';

const CHUNK = 12;
const VARIANTS = 4;

/** Deterministic pseudo-random in [0,1) — stable across refreshes. */
function hash01(n: number): number {
	const s = Math.sin(n * 12.9898) * 43758.5453;
	return s - Math.floor(s);
}

/**
 * Ink bleed: wraps visible text in small runs carrying one of a few
 * deterministic opacity/shadow variants, so typed characters look printed
 * on paper rather than rendered on screen. Decoration building is skipped
 * while an IME composition is active so input is never disturbed.
 */
export function inkBleed(enabled: () => boolean) {
	return ViewPlugin.fromClass(
		class {
			decorations: DecorationSet = Decoration.none;

			constructor(readonly view: EditorView) {
				this.build();
			}

			update(update: ViewUpdate): void {
				if (
					update.docChanged ||
					update.viewportChanged ||
					update.geometryChanged ||
					update.focusChanged
				) {
					this.build();
				}
			}

			private build(): void {
				if (!enabled() || this.view.composing) {
					this.decorations = Decoration.none;
					return;
				}
				const { from, to } = this.view.viewport;
				const text = this.view.state.doc.sliceString(from, to);
				const decos: { deco: Decoration; from: number; to: number }[] = [];
				let runStart = 0;
				let runPos = from;
				let inkOn = false;
				for (let i = 0; i < text.length; i++) {
					const ch = text[i];
					if (ch === '\n') continue;
					if (!inkOn) {
						runStart = i;
						runPos = from + i;
						inkOn = true;
					}
					if (i - runStart >= CHUNK - 1) {
						const variant = Math.floor(hash01(runPos) * VARIANTS);
						decos.push({
							deco: Decoration.mark({ class: `platen-ink platen-ink-${variant}` }),
							from: runPos,
							to: from + i + 1,
						});
						inkOn = false;
					}
				}
				if (inkOn && to > runPos) {
					const variant = Math.floor(hash01(runPos) * VARIANTS);
					decos.push({
						deco: Decoration.mark({ class: `platen-ink platen-ink-${variant}` }),
						from: runPos,
						to,
					});
				}
				this.decorations = Decoration.set(
					decos.map((d) => d.deco.range(d.from, d.to)),
					true,
				);
			}
		},
		{
			decorations: (v) => v.decorations,
		},
	);
}
