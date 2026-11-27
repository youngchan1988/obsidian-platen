import { App, PluginSettingTab } from 'obsidian';
import type { SettingDefinitionItem } from 'obsidian';
import type PlatenPlugin from './main';
import type { PlatenSettings } from './types';
import { CAPSULE_STYLE_LABELS, PAPER_STYLE_LABELS } from './types';

export const DEFAULT_SETTINGS: PlatenSettings = {
	enabled: true,
	lampEnabled: false,
	paperStyle: 'cream',
	capsuleStyle: 'cream',
	inkBleed: true,
	soundEnabled: true,
	soundVolume: 0.7,
	lampIntensity: 0.6,
	lampSpread: 148,
	lampReach: 100,
	scrollAnchor: 55,
	charGoal: 3000,
};

export class PlatenSettingTab extends PluginSettingTab {
	plugin: PlatenPlugin;

	constructor(app: App, plugin: PlatenPlugin) {
		super(app, plugin);
		this.plugin = plugin;
	}

	getSettingDefinitions(): SettingDefinitionItem[] {
		return [
			{
				type: 'group',
				heading: 'Mode',
				items: [
					{
						control: { type: 'toggle', key: 'enabled' },
						name: 'Typewriter mode',
						desc: 'Turn the platen writing experience on or off.',
					},
						{
							control: { type: 'toggle', key: 'lampEnabled' },
							name: 'Lamplight',
							desc: 'Night mode: a warm cone of light follows the caret.',
						},
						{
							control: { type: 'toggle', key: 'zen' },
							name: 'Zen mode',
							desc: 'Fullscreen focus mode: the sidebars, tabs and status bar step away, leaving only the sheet. Lasts for the session.',
						},
					],
			},
			{
				type: 'group',
				heading: 'Paper and carriage',
				items: [
					{
						control: {
							type: 'dropdown',
							key: 'paperStyle',
							options: PAPER_STYLE_LABELS,
						},
						name: 'Paper style',
						desc: 'Texture of the writing sheet.',
					},
					{
						control: {
							type: 'dropdown',
							key: 'capsuleStyle',
							options: CAPSULE_STYLE_LABELS,
						},
						name: 'Capsule style',
						desc: 'Finish of the carriage slider.',
					},
					{
						control: { type: 'toggle', key: 'inkBleed' },
						name: 'Ink bleed',
						desc: 'Worn-ribbon ink: per-letter density, bleed and double strikes.',
					},
				],
			},
			{
				type: 'group',
				heading: 'Sound',
				items: [
					{
						control: { type: 'toggle', key: 'soundEnabled' },
						name: 'Typewriter sound',
						desc: 'Mechanical keystroke sounds while typing.',
					},
					{
						control: {
							type: 'slider',
							key: 'soundVolume',
							min: 0,
							max: 1,
							step: 0.05,
						},
						name: 'Sound volume',
						desc: 'Loudness of the keystroke sound.',
					},
				],
			},
			{
				type: 'group',
				heading: 'Lamplight',
				items: [
					{
						control: {
							type: 'slider',
							key: 'lampIntensity',
							min: 0.1,
							max: 1,
							step: 0.05,
						},
						name: 'Light intensity',
						desc: 'Brightness of the lamp cone.',
					},
					{
						control: {
							type: 'slider',
							key: 'lampSpread',
							min: 60,
							max: 180,
							step: 4,
						},
						name: 'Light spread',
						desc: 'Width of the lamp cone in degrees.',
					},
					{
						control: {
							type: 'slider',
							key: 'lampReach',
							min: 40,
							max: 160,
							step: 5,
						},
						name: 'Light reach',
						desc: 'How far the lit fan reaches across the sheet.',
					},
				],
			},
			{
				type: 'group',
				heading: 'Writing',
				items: [
					{
						control: {
							type: 'slider',
							key: 'scrollAnchor',
							min: 10,
							max: 90,
							step: 5,
						},
						name: 'Caret anchor',
						desc: 'Vertical position of the caret line while typing, in % of the editor height.',
					},
					{
						control: {
							type: 'number',
							key: 'charGoal',
							min: 0,
							step: 100,
							placeholder: '0',
						},
						name: 'Character goal',
						desc: 'Goal shown in the status bar counter. 0 hides the goal.',
					},
				],
			},
		];
	}

	getControlValue(key: string): unknown {
		// Zen lives in the controller, not in the saved settings
		if (key === 'zen') return this.plugin.isZen();
		return (this.plugin.settings as unknown as Record<string, unknown>)[key];
	}

	async setControlValue(key: string, value: unknown): Promise<void> {
		if (key === 'zen') {
			this.plugin.setZen(value === true);
			return;
		}
		(this.plugin.settings as unknown as Record<string, unknown>)[key] = value;
		await this.plugin.saveSettings();
	}
}
