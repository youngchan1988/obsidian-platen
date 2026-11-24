/** Paper textures available for the writing surface. */
export type PaperStyle = 'cream' | 'bond' | 'speckle' | 'tent';

/** Finishes for the carriage capsule that follows the caret. */
export type CapsuleStyle = 'blue' | 'cream' | 'walnut' | 'rosewood' | 'blossom';

export interface PlatenSettings {
	/** Master switch for the typewriter experience. */
	enabled: boolean;
	/** Night-mode lamplight cone following the caret. */
	lampEnabled: boolean;
	paperStyle: PaperStyle;
	capsuleStyle: CapsuleStyle;
	/** Ink bleed effect on typed text. */
	inkBleed: boolean;
	soundEnabled: boolean;
	/** Sound output volume, 0–1. */
	soundVolume: number;
	/** Lamp cone brightness, 0–1. */
	lampIntensity: number;
	/** Lamp cone spread angle in degrees (30–180). */
	lampSpread: number;
	/** Lamp cone reach as % of the editor viewport height (40–160). */
	lampReach: number;
	/** Vertical caret anchor as % of the editor viewport height (10–90). */
	scrollAnchor: number;
	/** Character goal shown in the status bar counter, 0 disables it. */
	charGoal: number;
}

export const PAPER_STYLE_LABELS: Record<PaperStyle, string> = {
	cream: 'Classic cream',
	bond: 'White bond',
	speckle: 'Speckled kraft',
	tent: 'Dark tent',
};

export const CAPSULE_STYLE_LABELS: Record<CapsuleStyle, string> = {
	blue: 'Blue enamel',
	cream: 'Cream classic',
	walnut: 'Walnut',
	rosewood: 'Rosewood',
	blossom: 'Blossom',
};
