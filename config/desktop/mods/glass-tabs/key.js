// A flat lilac key with a dark outline.
import { div } from "gpui-kit";

export const INK = "#1f1a1d", OUTLINE = "#0b0809";

// The theme for text and icons that sit on a lilac key.
export const onKey = t => ({ ...t, foreground: INK, muted: INK, dim: "#4a3a50", hover: "#b98fc3",
  working: INK, blocked: INK, done: INK, idle: "#4a3a50", unknown: "#4a3a50" });

// Draws the key behind an element's children. Call it before the children are added.
export const keyFace = (el, fill, radius = 9) => el.relative()
  .child(div().absolute().top(0).left(0).right(0).bottom(0).rounded(radius).border(1.5).border_color(OUTLINE).bg(fill));
