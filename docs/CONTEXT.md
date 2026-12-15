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
  segmented selector, graph, popup, alert bar, separator, clock, chips card, badge, heading badge.
- **Not in the library:** layout (views, sections, heading cards are HA's own; the library only adds
  `tessera-heading-badge`), and weather, calendar, vacuum, status-row, todo, WiFi and stat cards (native or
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

1. **No card code before the maintainer says the plan is final.** Until then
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
10. **Repo docs describe the current state only: no dates, no decision log, no change history.** Git and GitHub
    (commits, pull requests, issues) keep the history. Dated decisions go in the vault planning notes.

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

- Remote `git@github.com:Gabelica/tessera.git`, default branch `main`.
- Never push to `main`. One branch per working session (`<area>/<change>`), unless the maintainer says otherwise.
- Open the pull request (assigned to `Gabelica`) only when the maintainer says the session is done or asks for it.
  The maintainer merges on GitHub.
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
- **Card blur**: `--ha-card-backdrop-filter` is in the HA frontend `dev` branch. Confirm it works on the release
  in use before relying on it.
- **rgb variables**: HA derives `--rgb-<name>` only for theme values written as hex. Values written as `rgba()`
  need their `rgb-` triplet set by hand, as a bare `"r, g, b"`.

## Where to look first

| Task | Start in |
|---|---|
| What a card must do | Vault `HomeAssistant/CustomComponentLibrary/Card options.md` |
| Theme structure and variables | Vault `HomeAssistant/CustomComponentLibrary/Theme set.md` |
| Decisions and task order | Vault `HomeAssistant/CustomComponentLibrary/CustomComponentLibrary.md` |
