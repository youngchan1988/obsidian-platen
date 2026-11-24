import { EditorView, ViewPlugin } from '@codemirror/view';
import type { ViewUpdate } from '@codemirror/view';

/**
 * Fires a callback whenever the caret may have moved: document edits,
 * selection changes or viewport changes (scroll restore, lazy loading).
 * Carriage, lamplight and any caret-following UI subscribe here instead of
 * polling.
 */
export function caretTracker(onCaretMoved: () => void) {
	return ViewPlugin.fromClass(
		class CaretTracker {
			constructor(readonly view: EditorView) {}

			update(update: ViewUpdate): void {
				if (
					update.docChanged ||
					update.selectionSet ||
					update.viewportChanged ||
					update.geometryChanged
				) {
					onCaretMoved();
				}
			}
		},
	);
}
