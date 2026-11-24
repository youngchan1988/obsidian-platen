import { Plugin } from 'obsidian';
import { PlatenController } from './controller';
import { DEFAULT_SETTINGS, PlatenSettingTab } from './settings';
import type { PlatenSettings } from './types';

export default class PlatenPlugin extends Plugin {
	settings!: PlatenSettings;
	private controller!: PlatenController;

	async onload(): Promise<void> {
		this.settings = Object.assign(
			{},
			DEFAULT_SETTINGS,
			(await this.loadData()) as Partial<PlatenSettings>,
		);

		this.controller = new PlatenController(this);
		this.controller.load();
		this.addSettingTab(new PlatenSettingTab(this.app, this));

		this.addCommand({
			id: 'platen-toggle',
			name: 'Toggle typewriter mode',
			callback: () => this.controller.toggleEnabled(),
		});
		// Both modes ship with default hotkeys by request (Mod+Shift+O night
		// mode, Mod+Shift+U Zen); a user binding still overrides either one.
		this.addCommand({
			id: 'platen-toggle-lamplight',
			name: 'Toggle lamplight',
			callback: () => this.controller.toggleLamplight(),
			hotkeys: [{ modifiers: ['Mod', 'Shift'], key: 'o' }],
		});
		this.addCommand({
			id: 'platen-toggle-zen',
			name: 'Toggle Zen mode',
			callback: () => this.controller.toggleZen(),
			hotkeys: [{ modifiers: ['Mod', 'Shift'], key: 'u' }],
		});

		this.addRibbonIcon('keyboard', 'Toggle typewriter mode', () =>
			this.controller.toggleEnabled(),
		);
	}

	onunload(): void {
		this.controller.unload();
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
		this.controller.applySettings();
	}

	/** Zen is session state that is never saved — the settings tab reads it here. */
	isZen(): boolean {
		return this.controller.isZen();
	}

	setZen(on: boolean): void {
		this.controller.setZen(on);
	}
}
