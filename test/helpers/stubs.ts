/** Plain stand-ins for HA's own elements, which do not exist outside HA. */
for (const tag of ["ha-card", "ha-icon", "ha-state-icon"]) {
  if (!customElements.get(tag)) customElements.define(tag, class extends HTMLElement {});
}
