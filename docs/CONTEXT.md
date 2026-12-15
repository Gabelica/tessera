# Tessera: context

Loaded at the start of every session (`CLAUDE.md` imports this file). This file holds what the code doesn't make
obvious: what the project is, the rules, how to work, decisions and gotchas. **What is where** (every card,
shared module, editor schema and theme variable) will be in `docs/CONTEXT-MAP.md`, generated from the code. The
generator is written together with the first code (the shared base); until then there is no map. Installing and
releasing is in `README.md`.

## The project

- **`tessera`** is a library of Home Assistant dashboard cards plus one matching theme. Every card follows HA's
  card conventions (`ha-card`, `getConfigForm`, `getGridOptions`, standard actions), takes all its entities and
  options from config or the visual editor, and takes its look from theme variables. It replaces the maintainer's
  single hard-coded dashboard card and two standalone cards (`clock-card`, `progress-button`), and is published
  for anyone through HACS.
- **Status: planning.** The plan is not final. It lives in the maintainer's Obsidian vault, folder
  `HomeAssistant/CustomComponentLibrary/`: `CustomComponentLibrary.md` (overview, decisions, tasks),
  `Card options.md` (options every card and each special card must have) and `Theme set.md` (theme research and
  structure). Read those before any work; they are the spec until it moves into this repo.
- **Planned layout** (nothing of it exists yet):

| Path | Role |
|---|---|
| `src/cards/` | One file per card (`tessera-<name>-card`), plus badges (`tessera-badge`, `tessera-heading-badge`) |
| `src/shared/` | Base class, action handling, theme tokens, style resolution, template rendering, formatting, chart drawing, chip and segmented components shared by several cards |
| `themes/tessera.yaml` | The one Tessera theme, `modes: light` and `dark` |
| `dev/` | Preview page with a mocked `hass`; also built into the public demo page |
| `dist/tessera.js` | The single bundle HACS installs |

- **Catalogue:** button (optional `progress:`), climate, media (presets `big` and `small`), sensor, number list,
  segmented selector, graph, popup, alert bar, separator, clock, chips card, badge, heading badge. Layout
  (views, sections, headings) is HA's own and not part of the library.
- **Stack:** Lit + TypeScript + rollup, one bundle (same setup as `Gabelica/progress-button`).
- **Related repos:** `Gabelica/clock-card` and `Gabelica/progress-button` move into this library and are archived
  after it ships. Their config option names stay working as aliases.
- Issues and pull requests: GitHub `Gabelica/tessera`.

## Rules

1. **No card code before the maintainer says the plan is final.** The user decided this on 2026-12-15. Until then
   only planning documents and project scaffolding change.
2. **Every visual property resolves in this order: card config, card-specific theme variable
   (`--tessera-<card>-<part>-<property>`), library-wide theme variable (`--tessera-<property>`), HA token, built-in
   fallback.** The theme carries the customization; config is for exceptions. A card must look right with no
   Tessera theme installed.
3. **Every `--tessera-*` variable a card reads is defined in `themes/tessera.yaml` and documented.** The build
   checks it, so the theme and the cards cannot drift apart.
4. **Templates are HA (Jinja) templates only, rendered by HA through `render_template`.** Never evaluate
   JavaScript from config, in `styles` or anywhere else.
5. **No personal data in this repo.** The repo is public: no real entity IDs from the maintainer's home, host
   names, URLs, IPs, user names or home paths in code, docs, tests, fixtures or screenshots. Use generic examples
   (`light.living_room`).
6. **Support only the current HA release.** `hacs.json` `homeassistant` is set to the HA version each release was
   built and tested on. Use the newest frontend features without fallbacks for older HA.
7. **Every option is in the visual editor**, including per-part `style:` blocks, `styles`, templates and
   `strings:`. A YAML-only option is a bug.
8. **No card-mod, no bundled fonts, no background images** in the library or the theme.
9. **`docs/CONTEXT-MAP.md` is generated** (once it exists). Never edit it by hand.

## How to work

- **Before committing**: nothing to run yet. The test, lint and map commands are added here with the toolchain.
- **Design**: cards that exist today on the maintainer's Dom or Home dashboards are matched to screenshots of
  those; new cards (badges, chips, heading badge, alert bar, segmented selector, sensor extras, graph additions)
  get a mockup approved before code.
- **Try it**: in HA on the `testing-components` dashboard, in new views made for Tessera, never on a live
  dashboard. Locally in the `dev/` preview page.
- **Text**: the library's own strings are English; every one can be overridden through the card's `strings:`.
  States, dates and numbers come from HA formatting in the user's language.
- **Motion**: short transitions on HA's `--ha-animation-duration-*`, none under `prefers-reduced-motion`.
- Commit messages: what and why; end with `Closes #n` when an issue is done.

## Git

- Remote `git@github.com:Gabelica/tessera.git`, default branch `main`. The initial commit was pushed to `main` directly with the user's approval (2026-12-15); everything after it goes through branches.
- Never push to `main`. Work on a branch (`<area>/<change>`), open a pull request assigned to `Gabelica`, and the
  maintainer merges it on GitHub.
- Open work goes in GitHub issues.

## Gotchas

- **HACS file name**: HACS finds the card only if `dist/` (or the release) has a `.js` named like the repo:
  `tessera.js`.
- **Theme install**: a HACS Dashboard repo cannot install a theme. Users copy `themes/tessera.yaml` into
  `/config/themes/` by hand (`frontend: themes: !include_dir_merge_named themes`). HA has no API to add a theme.
- **Popup editor**: the popup's `cards:` editor reuses HA's internal `hui-stack-card-editor` (through
  `hui-vertical-stack-card`'s `getConfigElement()`). It is not a public API; check it after every HA update and
  fall back to YAML editing if it breaks.
- **Card blur**: `--ha-card-backdrop-filter` was found in the HA frontend `dev` branch on 2026-12-15. Confirm it
  works on the release in use before relying on it.
- **rgb variables**: HA derives `--rgb-<name>` only for theme values written as hex. Values written as `rgba()`
  need their `rgb-` triplet set by hand, as a bare `"r, g, b"`.

## Decisions and findings

- **2026-12-15**: Generic cards, Lit + TypeScript, GitHub + HACS, name Tessera with prefix `tessera-`, MIT. (user rule)
- **2026-12-15**: One theme with light and dark modes in this repo, copied by hand; existing personal themes are
  only references. (user rule)
- **2026-12-15**: Native layout (sections view, sections, heading cards); the library adds content cards and a
  `tessera-heading-badge`, not a container card. (user rule)
- **2026-12-15**: Own popup card (hash, any cards, auto-open on conditions limitable by user and screen, swipe to
  close); confirmations use HA's `confirmation:`; action `message:` shows HA's snackbar. (user rule)
- **2026-12-15**: Dropped: weather, agenda, vacuum, status, todo, WiFi and stat cards (native or installed cards
  are used). Merged into the button: action tiles, light grid tiles. (user rule)
- **2026-12-15**: Graph scope is mini-graph-card's options plus `grid_lines`, `bands`, `points: last`,
  `x_axis_labels`, `color_mode`. (user rule)
- **2026-12-15**: Rebuild order once released: Main (Dom), then Home, then DeskDeck. (user rule)

## Where to look first

| Task | Start in |
|---|---|
| What a card must do | Vault `HomeAssistant/CustomComponentLibrary/Card options.md` |
| Theme structure and variables | Vault `HomeAssistant/CustomComponentLibrary/Theme set.md` |
| Decisions and task order | Vault `HomeAssistant/CustomComponentLibrary/CustomComponentLibrary.md` |
