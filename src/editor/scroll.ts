import { EditorView, ViewPlugin } from '@codemirror/view';
import type { ViewUpdate } from '@codemirror/view';

/**
 * Typewriter scrolling: after each document edit, glide the editor so the
 * caret line sits at a fixed vertical anchor (fraction of viewport height).
 * Only edits trigger scrolling — manual scrolling is never fought; the next
 * keystroke resumes the follow.
 *
 * `getAnchorFraction` returns the anchor as 0–1 of the viewport height, or 0
 * when typewriter mode is disabled.
 */
export function typewriterScroll(getAnchorFraction: () => number) {
	return ViewPlugin.fromClass(
		class TypewriterScroll {
			constructor(readonly view: EditorView) {}

			update(update: ViewUpdate): void {
				if (!update.docChanged) return;
				const anchor = getAnchorFraction();
				if (anchor <= 0) return;
				const { view } = this;
				// Defer one frame so CodeMirror's own scroll handling settles first
				window.requestAnimationFrame(() => {
					if (!view.dom.isConnected) return;
					const caret = view.coordsAtPos(view.state.selection.main.head);
					if (!caret) return;
					const scrollDOM = view.scrollDOM;
					const box = scrollDOM.getBoundingClientRect();
					const delta = caret.top - box.top - box.height * anchor;
					if (Math.abs(delta) < 1) return;
					// Large jumps (paste, huge edits) snap; typing glides
					const behavior = Math.abs(delta) > 300 ? 'auto' : 'smooth';
					scrollDOM.scrollTo({
						top: scrollDOM.scrollTop + delta,
						behavior,
					});
				});
			}
		},
	);
}
