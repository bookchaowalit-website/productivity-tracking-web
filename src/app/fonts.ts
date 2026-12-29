import { preload } from "react-dom"
import "./fonts.css"

// The font files are in public/fonts, their CSS in fonts.css. The classes set the --font-* variables.
export const inter = {
  className: "ff-inter",
  preload: ["/fonts/inter-latin.b7d69baf.woff2"],
}

export const geistMono = {
  variable: "ff-geist-mono",
  preload: ["/fonts/geist-mono-latin.5f3d6ad6.woff2"],
}

/** Asks for the main files before the CSS is read. Call it in the layout with the fonts the page uses. */
export function preloadFonts(...fonts: { readonly preload: readonly string[] }[]) {
  for (const href of fonts.flatMap((font) => font.preload)) {
    preload(href, { as: "font", type: "font/woff2", crossOrigin: "anonymous" })
  }
}
