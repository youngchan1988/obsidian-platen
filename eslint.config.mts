import obsidianmd from 'eslint-plugin-obsidianmd';
import globals from 'globals';
import { globalIgnores, defineConfig } from 'eslint/config';

export default defineConfig(
	globalIgnores([
		'node_modules',
		'dist',
		'esbuild.config.mjs',
		'version-bump.mjs',
		'versions.json',
		'main.js',
		'package.json',
		'package-lock.json',
		'tsconfig.json',
	]),
	{
		languageOptions: {
			globals: {
				...globals.browser,
			},
			parserOptions: {
				projectService: {
					allowDefaultProject: ['eslint.config.mts', 'manifest.json'],
				},
				tsconfigRootDir: import.meta.dirname,
				extraFileExtensions: ['.json'],
			},
		},
	},
	...obsidianmd.configs.recommended,
	// Platen's two headline shortcuts (night mode, Zen) ship as default hotkeys
	// on purpose — the plugin owner asked for them, and a user binding still
	// overrides each one. Scoped to where commands are registered; the
	// recommended set forbids silencing this rule with an inline comment.
	{
		files: ['src/main.ts'],
		rules: {
			'obsidianmd/commands/no-default-hotkeys': 'off',
		},
	},
	// "Zen" is the name of a mode, not a common adjective
	{
		rules: {
			'obsidianmd/ui/sentence-case': [
				'warn',
				{ enforceCamelCaseLower: true, ignoreWords: ['Zen'] },
			],
		},
	},
);
