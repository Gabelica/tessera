// The demo page's sections: every Tessera card and feature with example configs, written as YAML.

/** One section of the demo: a title and card configs as YAML. */
export interface DemoSection {
  title: string;
  icon: string;
  cards: string[];
}

/** Every card, in the order of the README. */
export const SECTIONS: DemoSection[] = [
  {
    title: "Buttons and chips",
    icon: "mdi:gesture-tap-button",
    cards: [
      `type: custom:tessera-heading-card
title: Living room
subtitle: 2 lights on
icon: mdi:sofa-outline
buttons:
  - entity: sensor.living_room_temperature
  - type: button
    icon: mdi:cart
    count: todo.shopping
line: after`,
      `type: custom:tessera-chips-card
chips:
  - type: template
    icon: mdi:home
    content: "{{ states('person.alex') | upper }}"
  - entity: sensor.power
  - entity: binary_sensor.front_door
  - type: button
    icon: mdi:bell-outline
    count: todo.shopping`,
      `type: custom:tessera-button-card
entity: light.living_room`,
      `type: custom:tessera-button-card
entity: light.desk
mode: slider`,
      `type: custom:tessera-button-card
entity: switch.coffee_machine
layout: large`,
      `type: custom:tessera-button-card
entity: timer.laundry
progress:
  source: timer
  show_value: true`,
    ],
  },
  {
    title: "Alerts and popup",
    icon: "mdi:bell-alert-outline",
    cards: [
      `type: custom:tessera-alert-bar-card
alerts:
  - conditions:
      - condition: state
        entity: binary_sensor.glucose_high
        state: "on"
    icon: mdi:water-alert
    text: "Glucose high · {{ states('sensor.glucose') }} mmol/L"
    severity: error
    action_label: Open
    tap_action:
      action: navigate
      navigation_path: "#glucose"
  - text: The front door has been open for 5 minutes
    severity: warning
    dismissible: true`,
      `type: custom:tessera-button-card
name: Open the popup
icon: mdi:card-multiple-outline
tap_action:
  action: navigate
  navigation_path: "#glucose"`,
      `type: custom:tessera-popup-card
hash: "#glucose"
title: Glucose
icon: mdi:water
cards:
  - type: custom:tessera-graph-card
    entities: [sensor.glucose]
    name: Glucose
    lower_bound: 2
    upper_bound: "~16"
    color_mode: state
    fill: none
    points: last
    x_axis_labels: true
    color_thresholds:
      - { value: 0, color: blue }
      - { value: 3.9, color: green }
      - { value: 10, color: red }
    bands:
      - { from: 3.9, to: 10, color: green }
    grid_lines: { show: true, interval: 2 }
    status:
      - { label: High, above: 10, color: red }
      - { label: Low, below: 3.9, color: blue }
      - { label: In range, color: green }`,
    ],
  },
  {
    title: "Climate",
    icon: "mdi:thermostat",
    cards: [
      `type: custom:tessera-climate-card
entity: climate.living_room
preset: panel
modes:
  style: buttons
  list: [heat, cool, dry, "off"]
extra_controls:
  - attribute: fan_mode
  - attribute: preset_mode
sensors:
  - entity: sensor.living_room_temperature
    secondary_entities: [sensor.living_room_humidity]
  - entity: sensor.bedroom_temperature`,
      `type: custom:tessera-climate-card
entity: climate.living_room
preset: compact`,
    ],
  },
  {
    title: "Media",
    icon: "mdi:music",
    cards: [
      `type: custom:tessera-media-card
entity: media_player.living_room_speaker
preset: big`,
      `type: custom:tessera-media-card
entity: media_player.living_room_speaker
preset: small`,
    ],
  },
  {
    title: "Sensors and graphs",
    icon: "mdi:chart-line",
    cards: [
      `type: custom:tessera-sensor-card
entity: sensor.living_room_temperature
name: Living room
secondary_entities: [sensor.living_room_humidity]
trend: true
min_max: true
sparkline:
  show: true
  position: background`,
      `type: custom:tessera-sensor-card
entity: sensor.power
sparkline:
  show: true
  position: under
color_thresholds:
  - { value: 0, color: green }
  - { value: 1000, color: orange }
  - { value: 2000, color: red }`,
      `type: custom:tessera-graph-card
name: Temperatures
icon: mdi:thermometer
hours_to_show: 48
show_state: false
show_labels: true
entities:
  - entity: sensor.living_room_temperature
    name: Living room
  - entity: sensor.bedroom_temperature
    name: Bedroom
  - entity: sensor.outdoor_temperature
    name: Outdoor`,
      `type: custom:tessera-graph-card
name: Power by hour
entities: [sensor.power]
chart_type: bar
group_by: hour
hours_to_show: 12
show_extrema: true
show_average: true
height: 100`,
    ],
  },
  {
    title: "Selectors and sliders",
    icon: "mdi:tune-variant",
    cards: [
      `type: custom:tessera-segmented-card
entity: input_select.season
title: Season`,
      `type: custom:tessera-number-list-card
title: Levels
icon: mdi:tune-vertical
step_buttons: true
selector:
  entity: select.vacuum_power
  title: Suction
entities:
  - entity: light.living_room
  - entity: cover.blinds
  - entity: input_number.target_humidity
  - entity: climate.living_room`,
    ],
  },
  {
    title: "Clock",
    icon: "mdi:clock-outline",
    cards: [
      `type: custom:tessera-clock-card
show_day: true
size: 260`,
      `type: custom:tessera-clock-card
show_background: true
background_shape: circle
background_color: "rgba(0, 0, 0, 0.55)"
number_color: "#f1f1f1"
show_day: true
day_position: inline
day_format: short
size: 260`,
    ],
  },
  {
    title: "Tile card features",
    icon: "mdi:puzzle-outline",
    cards: [
      `type: custom:demo-tile
entity: light.living_room
features:
  - type: custom:tessera-progress-feature
    show_value: true
  - type: custom:tessera-slider-feature
    show_value: true`,
      `type: custom:demo-tile
entity: climate.living_room
features:
  - type: custom:tessera-segmented-feature
    attribute: hvac_mode
  - type: custom:tessera-slider-feature
    slider_style: thin
    step_buttons: true
    show_value: true`,
    ],
  },
];
