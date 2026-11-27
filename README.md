# Platen

A typewriter writing experience for [Obsidian](https://obsidian.md): the
editor becomes a sheet of textured paper, a metal carriage with a capsule
slider follows your caret, every keystroke lands with a synthesized
mechanical strike, and a warm cone of lamplight lights up your words at
night.

![Platen — typewriter mode](https://img.shields.io/badge/obsidian-typewriter-brown) ![minAppVersion](https://img.shields.io/badge/minAppVersion-1.13.0-blue)

## Features

- **Typewriter paper** — four sheet styles (classic cream, white bond,
  speckled kraft, dark tent) with fiber grain, speckles and a typewriter
  typeface that keeps CJK text even.
- **Carriage** — a metal rail and capsule slider glide to the caret with a
  type hammer that strikes on every key. Five capsule finishes: blue enamel,
  cream, walnut, rosewood, blossom.
- **Typewriter scroll** — the sheet climbs while the caret line stays put,
  like a real machine. Manual scrolling is never fought.
- **Mechanical sound** — procedural Web Audio synthesis (no audio files):
  key strikes with stereo pan by key position, a heavier space bar, a soft
  backspace, and the return bell with carriage zip.
- **Ink bleed** — every character takes its own ink from a content hash:
  per-letter density and strike pressure, soft bleed into the paper, tiny
  misregistration and the occasional double-strike ghost, like a worn
  ribbon. The same text always prints the same; an edit re-inks only the
  struck neighbours; CJK is kept deliberately lighter so dense glyphs stay
  crisp at reading size.
- **Lamplight** — night mode with a warm cone of light following the caret;
  intensity, spread and reach are adjustable.
- **Zen mode** — fullscreen focus: the ribbon, sidebars, tab bar, view header
  and status bar step away, leaving only the sheet. Nothing is collapsed or
  resized behind the scenes, so everything returns exactly as it was. Zen
  lasts for the session and is never saved. Press `Esc` (or leave fullscreen
  any other way) to step out of Zen. On platforms without the Fullscreen API
  (phones) it hides the chrome without going fullscreen.
- **Chinese input** — IME composition is fully respected: no strike sounds,
  the ink freezes instead of flickering while composing, and no scroll
  jumps.
- **Status counter** — live character count with an optional goal
  (`123 / 3 000`).

## Commands

| Command | ID | Default hotkey |
| --- | --- | --- |
| Toggle typewriter mode | `platen-toggle` | — |
| Toggle lamplight | `platen-toggle-lamplight` | `Ctrl/Cmd + Shift + O` |
| Toggle Zen mode | `platen-toggle-zen` | `Ctrl/Cmd + Shift + U` |

The ribbon keyboard icon toggles typewriter mode as well. Both hotkeys are
defaults: reassign them in **Settings → Hotkeys** if they clash with your
setup.

## Settings

- **Mode** — typewriter mode, lamplight, Zen mode.
- **Paper and carriage** — paper style, capsule style, ink bleed.
- **Sound** — typewriter sound on/off, volume.
- **Lamplight** — intensity, spread, reach.
- **Writing** — caret anchor position, character goal.

## Privacy

Platen runs entirely offline. It makes no network requests, collects no
telemetry, and reads or writes nothing outside the editor you are typing in.

## Manual install

Copy `main.js`, `manifest.json` and `styles.css` to
`<Vault>/.obsidian/plugins/obsidian-platen/`, reload Obsidian, and enable
**Platen** in **Settings → Community plugins**.

## Development

```bash
npm install
npm run dev      # esbuild watch with inline sourcemaps
npm run build    # typecheck + minified bundle
npm run lint     # eslint with obsidianmd rules
```

## License

0-BSD
