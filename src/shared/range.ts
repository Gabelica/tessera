// The coloured range slider shared by the number list and the slider tile feature: thin Dom track or thick bar.
import { css, type CSSResult } from "lit";

/**
 * CSS for `input.slider` (`type="range"`) with a filled track: `--p` on the input is the fill in percent.
 * Add the class `thick` for a tall bar like HA's tile features (`--control-slider-thickness`,
 * `--control-slider-border-radius`). The arguments are resolved part values (`unsafeCSS(partVar(...))`).
 */
export function rangeStyles(fill: CSSResult, track: CSSResult, thumb: CSSResult): CSSResult {
  return css`
      .slider {
        -webkit-appearance: none;
        appearance: none;
        flex: 1 1 auto;
        width: 100%;
        min-width: 0;
        height: 28px;
        margin: 0;
        background: transparent;
        cursor: pointer;
        --tsr-track: linear-gradient(90deg, ${fill} var(--p, 50%), ${track} var(--p, 50%));
      }
      .slider::-webkit-slider-runnable-track {
        height: 6px;
        border-radius: 3px;
        background: var(--tsr-track);
      }
      .slider::-moz-range-track {
        height: 6px;
        border-radius: 3px;
        background: var(--tsr-track);
      }
      .slider::-webkit-slider-thumb {
        -webkit-appearance: none;
        width: 22px;
        height: 22px;
        border-radius: 50%;
        background: ${thumb};
        margin-top: -8px;
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
      }
      .slider::-moz-range-thumb {
        width: 22px;
        height: 22px;
        border: 0;
        border-radius: 50%;
        background: ${thumb};
        box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4);
      }
      .slider.thick {
        height: var(--control-slider-thickness, 40px);
      }
      .slider.thick::-webkit-slider-runnable-track {
        height: var(--control-slider-thickness, 40px);
        border-radius: var(--control-slider-border-radius, 12px);
      }
      .slider.thick::-moz-range-track {
        height: var(--control-slider-thickness, 40px);
        border-radius: var(--control-slider-border-radius, 12px);
      }
      .slider.thick::-webkit-slider-thumb {
        width: 4px;
        height: 24px;
        border-radius: 2px;
        margin-top: calc((var(--control-slider-thickness, 40px) - 24px) / 2);
        box-shadow: none;
      }
      .slider.thick::-moz-range-thumb {
        width: 4px;
        height: 24px;
        border-radius: 2px;
        box-shadow: none;
      }
  `;
}
