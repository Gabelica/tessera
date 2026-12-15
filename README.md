# Tessera

A library of Home Assistant dashboard cards with one matching theme.

Every card takes its entities and options from YAML or the visual editor, follows Home Assistant's card
conventions, and gets its look from theme variables, so one theme styles every card and each card can still
override what it needs.

> **Status:** early development, not released yet.

## Cards

| Card | Type | What it does |
|---|---|---|
| Alert bar | `custom:tessera-alert-bar-card` | Coloured banners that show while their HA conditions hold: icon, text (templates allowed), an action label, any tap, hold or double tap action (such as opening a popup), and an optional dismiss button. Stacked or one at a time; takes no space when no alert shows |
| Button | `custom:tessera-button-card` | One entity as a compact, large or icon-only button, with an optional progress bar (brightness, timer, value) or a slider, and sub-buttons |
| Climate | `custom:tessera-climate-card` | A climate entity as a panel: power button or coloured power row, target temperature with − and + (low and high for heat/cool), modes as buttons, icons or a dropdown, fan, swing and preset controls, and room tiles. Presets `panel` and `compact` |
| Media | `custom:tessera-media-card` | Any media player: header, artwork (or blurred behind the card), title and artist, a progress bar that seeks on tap, transport controls, volume, source, sound mode and speaker grouping. Presets `big` and `small` |
| Number list | `custom:tessera-number-list-card` | Rows of sliders for numbers, brightness, position, volume, fan speed and climate setpoints, thin or thick, with optional − and + buttons and a selector on top |
| Popup | `custom:tessera-popup-card` | Any cards (HA's own, HACS or Tessera) in a sheet over the dashboard. Opens on a URL hash, so any card opens it with a `navigate` action, or by itself while conditions hold. A bottom sheet on phones (swipe down to close) and a centered dialog on wide screens. Cards are added in the visual editor with HA's own card picker |
| Segmented selector | `custom:tessera-segmented-card` | Labelled choices on a track: an entity's options or modes (select, vacuum fan speed, climate, media source, fan, water heater, humidifier) or your own buttons |
| Sensor | `custom:tessera-sensor-card` | A sensor tile: big value, secondary values, and an optional trend arrow, sparkline, today's minimum and maximum and colour by value |
| Chips | `custom:tessera-chips-card` | A row of chips: entity states, texts (templates allowed) and icon buttons with a count dot |
| Clock | `custom:tessera-clock-card` | A digital clock with a seconds ring, the date and the weekday (above, below or before the date). Takes the options of `clock-card` unchanged |
| Graph | `custom:tessera-graph-card` | History of one or more entities as a line or bar chart: mini-graph-card's options plus shaded bands, dotted grid lines, a dot on the last value, start and end labels, colour by current value, a big current value and a status tag |
| Heading | `custom:tessera-heading-card` | A section header with icon, title, subtitle, meta text and chip buttons, or a separator line |
| Badge | `custom:tessera-badge` | One chip in the view's badge row |

### Tile card features

Three controls also work inside Home Assistant's own tile card (Features → Add feature). They use the tile's
entity unless they name their own, and its colour.

| Feature | Type | What it is |
|---|---|---|
| Segmented selector | `custom:tessera-segmented-feature` | Labelled choices on a track, for select helpers, climate, fan and media modes, vacuum fan speeds or manual choices |
| Progress bar | `custom:tessera-progress-feature` | Brightness, a timer's time left, a numeric state, an attribute or a template, as a thin bar or a full-height bar with the value |
| Slider | `custom:tessera-slider-feature` | A thick bar or thin track for any number: input_number, number, light brightness, cover position, volume, fan speed, climate setpoints; optional − and + and the value |

Every option is in the visual editor. Each card's parts can be styled under `style:` (for example
`style: { chip: { border_radius: 8 } }`), in the theme as `--tessera-<card>-<part>-<property>`, or with CSS
in `styles` (Home Assistant templates allowed).

## Development

```bash
npm install
npm run check   # type check, lint, tests, theme check, context map check, build
npm run build   # dist/tessera.js
npm run demo    # the demo page in dev/site/
python3 -m http.server -d dev/site 8000   # then open http://localhost:8000
```

The demo page shows every card on a simulated Home Assistant: the cards react to taps, an entity editor
changes states, each card's YAML can be edited and copied, and the theme switches between Tessera and Home
Assistant's default, in light and dark mode (`?theme=default&mode=dark` in the URL).

## Theme

The repository includes one theme, `themes/tessera.yaml`, with light and dark modes. It also styles Home
Assistant's own cards, Bubble Card, mini-media-player and the weather forecast card.

Copy it to `/config/themes/` (with `frontend: themes: !include_dir_merge_named themes` in `configuration.yaml`),
reload themes, and pick **Tessera** in your profile.

## License

MIT
