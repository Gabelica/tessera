# Tessera: context

Loaded at the start of every session (`CLAUDE.md` imports this file). This file holds what the code doesn't make
obvious: what the project is, the rules, how to work, decisions and gotchas. **What is where** (every card,
shared module, style part and npm script) is in `docs/CONTEXT-MAP.md` and `docs/context-map/`, generated from the
code by `npm run map`. Installing and releasing is in `README.md`.

## The project

- **`tessera`** is a library of Home Assistant dashboard cards plus one matching theme. Every card follows HA's
  card conventions (`ha-card`, `getConfigForm`, `getGridOptions`, standard actions), takes all its entities and
  options from config or the visual editor, and takes its look from theme variables. It replaces the maintainer's
  single hard-coded dashboard card and two standalone cards (`clock-card`, `progress-button`), and is published
  for anyone through HACS.
- **Status: in development.** The spec lives in the maintainer's Obsidian vault, folder
  `HomeAssistant/CustomComponentLibrary/`: `CustomComponentLibrary.md` (overview, tasks), `Card options.md`
  (options of every card), `Theme set.md` (theme research) and `Implementation design.md` (shared base, tokens,
  tests). Read the card's section there before building a card.
- **Layout:**

| Path | Role |
|---|---|
| `src/cards/` | One file per card (`tessera-<name>-card`), plus the badge (`tessera-badge`) and tile card features |
| `src/shared/` | Base class, action handling, theme tokens, style resolution, template rendering, formatting, chart drawing, chip and segmented components shared by several cards |
| `themes/tessera.yaml` | The one Tessera theme, `modes: light` and `dark` |
| `scripts/` | Theme check, context map generator, HA variable list (`ha-variables.txt`) |
| `test/` | Vitest unit and render tests (happy-dom, fake `hass`, stand-ins for HA elements) |
| `dev/` | The demo page: every card on a fake `hass` (`demo-hass.ts`), HA's default variables (`ha-defaults.css`), built by `npm run demo` into `dev/site/` and published to GitHub Pages after each release |
| `dist/tessera.js` | The single bundle HACS installs |

- **Catalogue:** button (optional `progress:`), climate, media (presets `big` and `small`), sensor, number list,
  segmented selector, graph, popup, alert bar, clock, chips card, badge, heading card (which also draws
  separator lines). The segmented
  selector, the progress bar and the coloured slider also ship as features for HA's tile card.
- **Not in the library:** layout (views and sections are HA's own; headers come from `tessera-heading-card` or a
  card's own optional header, because HA's heading card editor cannot add custom heading badges), and weather, calendar, vacuum, status-row, todo, WiFi and stat cards (native or
  established HACS cards cover them; the theme styles them).
- **Popup:** opens on a URL hash, holds any cards, auto-opens on HA conditions (limitable by `user` and `screen`),
  swipe down to close. Confirmations use HA's own `confirmation:`; an action's `message:` shows HA's snackbar.
- **Graph:** mini-graph-card's option set plus `grid_lines`, `bands`, `points: last`, `x_axis_labels` and
  `color_mode`. Forecast charts are not in scope.
- **Stack:** Lit + TypeScript + rollup, one bundle (same setup as `Gabelica/progress-button`).
- **Related repos:** `Gabelica/clock-card` and `Gabelica/progress-button` move into this library and are archived
  after it ships. Their config option names stay working as aliases.
- Issues and pull requests: GitHub `Gabelica/tessera`.

## Rules

1. **Every visual property resolves in this order: card config (`style:`, set on the host as
   `--tsr-<part>-<property>`), card-specific theme variable (`--tessera-<card>-<part>-<property>`), HA variable,
   built-in fallback.** Build it with the card's parts table and `partStyles()` / `partVar()` in
   `src/shared/style.ts`, never by hand. A card must look right with no Tessera theme installed.
2. **Use HA's own variables; a new Tessera-wide theme variable needs a reason HA has nothing for it.** There are
   two (`tessera-tint-strength`, `tessera-glow`). Per-part `--tessera-<card>-*` variables are optional theme
   overrides and are not set in the theme. `npm run check:theme` fails on a theme variable HA does not use and on a
   `--tessera-*` name written out in `src/` that the theme does not set.
3. **Templates are HA (Jinja) templates only, rendered by HA through `render_template`.** Never evaluate
   JavaScript from config, in `styles` or anywhere else.
4. **No personal data in this repo.** The repo is public: no real entity IDs from the maintainer's home, host
   names, URLs, IPs, user names or home paths in code, docs, tests, fixtures or screenshots. Use generic examples
   (`light.living_room`).
5. **Support only the current HA release.** `hacs.json` `homeassistant` is set to the HA version each release was
   built and tested on. Use the newest frontend features without fallbacks for older HA.
6. **Every option is in the visual editor**, including per-part `style:` blocks, `styles`, templates and
   `strings:`. A YAML-only option is a bug.
7. **No card-mod, no bundled fonts, no background images** in the library or the theme.
8. **`docs/CONTEXT-MAP.md` and `docs/context-map/` are generated.** Never edit them by hand. Every source file
   starts with a `//` line saying what it is, and every export and method has a doc comment; the generator fails
   otherwise.

## How to work

- **Before committing**: `npm run map`, then `npm run check` (type check, lint, tests, theme check, map check,
  build). CI runs the same on every pull request.
- **New card**: a file in `src/cards/` extending `TesseraElement` (`src/shared/base.ts`), with an exported
  `<NAME>_PARTS` table, `getConfigForm()` built from `src/shared/editor.ts`, `getStubConfig()`,
  `getGridOptions()`; register it in `src/tessera.ts`; render tests in `test/` (`mount()` from
  `test/helpers/render.ts`), including one that every option is in the editor schema.
- **HA update**: refresh `scripts/ha-variables.txt` with `node scripts/extract-ha-variables.mjs <frontend checkout>
  <release>` from the matching `home-assistant/frontend` tag, refresh `dev/ha-defaults.css` the same way with
  `node scripts/extract-ha-defaults.mjs <frontend checkout> <release>`, and raise `hacs.json` `homeassistant`.
- **Design**: cards that exist today on the maintainer's Dom or Home dashboards are matched to screenshots of
  those; new cards (badges, chips, heading card, alert bar, segmented selector, sensor extras, graph additions)
  get a mockup approved before code.
- **Try it**: in HA on the `testing-components` dashboard, in new views made for Tessera, never on a live
  dashboard. Locally on the demo page: `npm run demo`, then `python3 -m http.server -d dev/site 8000`. A new card
  or option gets an example in `dev/demo-cards.ts`, and a new entity domain a few services in `dev/demo-hass.ts`.
- **Text**: the library's own strings are English; every one can be overridden through the card's `strings:`.
  States, dates and numbers come from HA formatting in the user's language.
- **Motion**: short transitions on HA's `--ha-animation-duration-*`, none under `prefers-reduced-motion`.
- Commit messages: what and why; end with `Closes #n` when an issue is done.

## Git

- Remote `git@github.com:Gabelica/tessera.git`, default branch `main`. Changes reach `main` through pull requests.
- Unit tests run on every pull request; a failing check blocks the merge (branch protection on `main`, switched on
  with the CI setup).
- Every merge to `main` publishes a release: the workflow builds `tessera.js`, tags `vX.Y.Z` and attaches
  `tessera.js` and `themes/tessera.yaml`. The pull request's label `major`, `minor` or `patch` picks the bump; no
  label means `patch`. The version exists only in the tag and the built bundle, never committed. `0.x` until the
  maintainer's main dashboard runs on Tessera, then `1.0.0`.
- Open work goes in GitHub issues.

## Gotchas

- **HACS file name**: HACS finds the card only if `dist/` (or the release) has a `.js` named like the repo:
  `tessera.js`.
- **Theme install**: a HACS Dashboard repo cannot install a theme. Users copy `themes/tessera.yaml` into
  `/config/themes/` by hand (`frontend: themes: !include_dir_merge_named themes`). HA has no API to add a theme.
- **Popup editor**: the popup's `cards:` editor reuses HA's internal `hui-stack-card-editor` (through
  `hui-vertical-stack-card`'s `getConfigElement()`). It is not a public API; check it after every HA update and
  fall back to YAML editing if it breaks.
- **Badge type**: a badge's `type` is `custom:tessera-badge`, so its chip type is written `chip_type`. In chip
  lists (`chips:`, `buttons:`) it is `type`.
- **Nested elements and `styles`**: CSS in a card's `styles` reaches only that card's shadow root. Chips are their
  own elements: style them through the `chip*` parts under `style:` (inherited as variables) or each chip's own
  `styles`.
- **`--tsr-<part>-<prop>` names are taken**: they carry the `style:` options. A card's own runtime variable must
  not match one (a per-button `--tsr-mode-color` silently overrode the `mode` part's colour); use another name,
  such as `--tsr-hvac-mode-color`.
- **Native `<select>` value**: Lit sets `.value` before the options exist, so the selection is lost. Put the value
  in `data-value` and set it in `updated()` (see the climate card).
- **Hiding a card**: set `this.hidden` and fire `card-visibility-changed`; HA's `hui-card` then hides its wrapper,
  so no empty grid cell is left. Set `connectedWhileHidden = true` so the card keeps updating and can show itself
  again (see the media card's `hide_when_off`).
- **HA's late formatters**: HA first passes `hass` with formatters that know no units or translations, then
  replaces `formatEntityState` once the entity registry and translations load. `TesseraElement.shouldUpdate`
  re-renders when those functions change; a card that caches formatted text must do the same.
- **Popup and hidden cards**: HA's `hui-card` hides a hidden card's wrapper with `display: none`, and a modal
  `<dialog>` under a `display: none` ancestor does not render, even in the top layer. The popup therefore shows
  itself (`card-visibility-changed` true) while open and hides again when closed. The dialog stays in the card's
  shadow root so the view's theme applies and child cards' `hass-action` events reach HA.
- **Demo page on GitHub Pages**: the `Demo page` workflow deploys only when the repository's Pages source is set
  to "GitHub Actions"; otherwise its deploy job fails (the release itself is not affected).
- **Text on coloured fills**: use `--text-primary-color` (HA's "text on a primary-coloured fill"), never white.
  Tessera's dark mode uses light pastel fills with dark text there. A gradient or tint over a fill moves away
  from that text colour (see `AWAY_FROM_TEXT` in the alert bar), not towards black. A control inside a coloured
  fill takes the fill's text colour (the climate power row's dropdown).
- **rgb variables**: HA derives `--rgb-<name>` only for theme values written as hex. Values written as `rgba()`
  need their `rgb-` triplet set by hand, as a bare `"r, g, b"`.

## Where to look first

| Task | Start in |
|---|---|
| What a card must do | Vault `HomeAssistant/CustomComponentLibrary/Card options.md` |
| A new card | `src/cards/chips-card.ts` (smallest full example), `src/shared/base.ts`, `src/shared/editor.ts` |
| Colours, parts, theme variables | `src/shared/style.ts`, `src/shared/colors.ts`, `themes/tessera.yaml` |
| Actions and gestures | `src/shared/actions.ts`, `src/shared/gestures.ts` |
| Theme structure and variables | Vault `HomeAssistant/CustomComponentLibrary/Theme set.md` |
| Decisions and task order | Vault `HomeAssistant/CustomComponentLibrary/CustomComponentLibrary.md` |
