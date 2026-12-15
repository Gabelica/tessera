// The bundle entry: registers every Tessera card, badge and helper element with HA and logs the version.
import { TesseraBadge } from "./cards/badge";
import { TesseraButtonCard } from "./cards/button-card";
import { TesseraAlertBarCard } from "./cards/alert-bar-card";
import { TesseraPopupCard, TesseraPopupCardEditor } from "./cards/popup-card";
import { TesseraClockCard } from "./cards/clock-card";
import { TesseraClimateCard } from "./cards/climate-card";
import { TesseraChipsCard } from "./cards/chips-card";
import { TesseraMediaCard } from "./cards/media-card";
import { TesseraGraphCard } from "./cards/graph-card";
import { TesseraHeadingCard } from "./cards/heading-card";
import { TesseraNumberListCard } from "./cards/number-list-card";
import { TesseraSegmentedCard } from "./cards/segmented-card";
import { TesseraSensorCard } from "./cards/sensor-card";
import { TesseraChip } from "./shared/chip";
import { TesseraSegmented } from "./shared/segmented";
import { registerBadge, registerCard, registerElement, registerFeature } from "./shared/register";
import { TesseraProgressFeature, TesseraSegmentedFeature, TesseraSliderFeature } from "./cards/tile-features";
import { VERSION } from "./version";

registerElement("tessera-chip", TesseraChip);
registerElement("tessera-segmented", TesseraSegmented);
registerCard("tessera-button-card", TesseraButtonCard, {
  name: "Tessera button",
  description: "One entity as a button: compact, large or icon only, with an optional progress bar or slider.",
});
registerCard("tessera-climate-card", TesseraClimateCard, {
  name: "Tessera climate",
  description: "A climate entity as a panel: power, target temperature with − and +, modes, extra controls and room tiles.",
});
registerCard("tessera-alert-bar-card", TesseraAlertBarCard, {
  name: "Tessera alert bar",
  description: "Coloured banners that show while their conditions hold and open a popup or run an action.",
});
registerElement("tessera-popup-card-editor", TesseraPopupCardEditor);
registerCard("tessera-popup-card", TesseraPopupCard, {
  name: "Tessera popup",
  description: "Any cards in a sheet that opens on a URL hash or by itself on conditions.",
  preview: false,
});
registerCard("tessera-clock-card", TesseraClockCard, {
  name: "Tessera clock",
  description: "A digital clock with a seconds ring, the date and the weekday.",
});
registerCard("tessera-chips-card", TesseraChipsCard, {
  name: "Tessera chips",
  description: "A row of chips: entity states, texts and icon buttons with a count.",
});
registerCard("tessera-graph-card", TesseraGraphCard, {
  name: "Tessera graph",
  description: "History of one or more entities as a line or bar chart, with a big current value, status, bands and grid lines.",
});
registerCard("tessera-heading-card", TesseraHeadingCard, {
  name: "Tessera heading",
  description: "A section header with icon, title, meta text and buttons, or a separator line.",
});
registerCard("tessera-media-card", TesseraMediaCard, {
  name: "Tessera media",
  description: "Any media player: the big player with artwork, progress, controls and volume, or one small row.",
});
registerCard("tessera-number-list-card", TesseraNumberListCard, {
  name: "Tessera number list",
  description: "Rows of sliders for numbers, brightness, position, volume, fan speed and climate setpoints, with an optional selector on top.",
});
registerCard("tessera-segmented-card", TesseraSegmentedCard, {
  name: "Tessera segmented selector",
  description: "Labelled choices on a track: an entity's options or modes, or your own buttons.",
});
registerCard("tessera-sensor-card", TesseraSensorCard, {
  name: "Tessera sensor",
  description: "A sensor tile: big value, secondary values, and an optional trend arrow, sparkline and today's minimum and maximum.",
});
registerBadge("tessera-badge", TesseraBadge, {
  name: "Tessera badge",
  description: "One chip in the view's badge row: an entity, a text or an icon button.",
});

registerFeature("tessera-segmented-feature", TesseraSegmentedFeature, "Tessera segmented selector");
registerFeature("tessera-progress-feature", TesseraProgressFeature, "Tessera progress bar");
registerFeature("tessera-slider-feature", TesseraSliderFeature, "Tessera slider");

console.info(`%c TESSERA %c ${VERSION} `, "color:#fff;background:#7c3aed;font-weight:700", "color:#7c3aed;background:#fff");
