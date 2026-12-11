/**
 * Ready-made store catalog.
 *
 * HOW TO ADD A PRODUCT
 * Copy one of the objects below, give it a unique `id`, and edit the fields:
 *   - name:         Title shown on the card.
 *   - price:        Price in EGP (number). Shown under the product.
 *   - description:  One or two short sentences.
 *   - art:          Placeholder illustration used until you add photos.
 *                   One of: "tag", "sphere", "tumbler", "soundwave", "sword", "cube".
 *   - images:       Optional list of photos for the swipeable gallery. Drop the
 *                   files in `public/store/<product-id>/` and list them, e.g.
 *                   ["store/collapsible-sword/1.png", "store/collapsible-sword/2.png"].
 *                   These photos are tinted live to the selected color, so they
 *                   work best as a WHITE or LIGHT GRAY print on a TRANSPARENT
 *                   background (PNG cut-out).
 *   - imagesByColor: Optional. Real photos per color, which replace the tinted
 *                   ones when that color is picked, e.g.
 *                   { Black: ["store/collapsible-sword/black-1.jpg"] }.
 *   - colors:       Optional list of color names from STORE_COLORS. Leave it
 *                   out to offer every color. The first one is the default.
 *                   You can also give your own entries instead of names, e.g.
 *                   { name: "Great Ball", hex: "#2E6FE8", hex2: "#F4F4F6" }
 *                   (hex2 = second color of a two-tone print, price = optional
 *                   price for that choice).
 *   - colorLabel:   Optional title for the picker, e.g. "Style". Default "Color".
 *   - options:      Optional text fields the customer fills in before ordering.
 *                   Add `type: "spotify"` to require a Spotify link, or
 *                   `type: "choice", choices: ["A", "B"]` for buttons.
 *   - badge:        Optional short label such as "New" or "Popular".
 *
 * Prices below are placeholders. Update them to your real prices.
 */

/**
 * Filament colors offered in the store, named after PATRON PLA+ spools.
 * Patron does not publish hex codes, so these are close estimates. Hold a
 * spool next to the screen and adjust the hex if a swatch looks off.
 */
export const STORE_COLORS = [
  { name: "Black", hex: "#1F2023" },
  { name: "White", hex: "#F4F4F6" },
  { name: "Silver", hex: "#B8BCC4" },
  { name: "Space Grey", hex: "#5B5F66" },
  { name: "Red", hex: "#D7262B" },
  { name: "Orange", hex: "#FF7A12" },
  { name: "Yellow", hex: "#F7D21E" },
  { name: "Pink", hex: "#F27BB0" },
  { name: "Violet", hex: "#7B4FC9" },
  { name: "Purple", hex: "#6A2C91" },
  { name: "Blue", hex: "#1F5FD1" },
  { name: "Baby Blue", hex: "#9CCFF0" },
  { name: "Turquoise", hex: "#1BB5B0" },
  { name: "Mint Green", hex: "#8FE0B5" },
  { name: "Green", hex: "#2FA84F" },
  { name: "Dark Green", hex: "#1F4D35" },
  { name: "Olive Green", hex: "#6B7232" },
  { name: "Sand Brown", hex: "#C2A476" },
];

const STORE_PRODUCTS = [
  {
    // Design: "Stainless Katana Sword (Print in Place)" by Mr_Andre
    // https://makerworld.com/en/models/1033319
    // License: MakerWorld Standard Digital File License. Selling prints needs the
    // designer's permission (commercial access via patreon.com/Mr_Andre).
    id: "collapsible-sword",
    name: "Collapsible Katana",
    price: 250,
    description: "Print-in-place katana with a curved telescoping blade that slides out with a flick and collapses back into the handle. Display piece, not a toy for young kids.",
    art: "sword",
    images: [],
    colors: ["Silver", "Black", "White", "Red", "Blue", "Violet", "Space Grey"],
    badge: "New",
    options: [],
  },
  {
    // Designs:
    //   Keychain: https://makerworld.com/en/models/747805 (Standard Digital File License)
    //   Clickers: https://makerworld.com/en/models/2345033 by Steelman
    //             (Standard Digital File License, commercial license on Patreon)
    id: "pokeball-keychain",
    name: "Pokeball Keychain",
    price: 70,
    description: "Mini ball keychain that opens and closes, or the clicker version with a satisfying keyboard click inside.",
    art: "sphere",
    images: [],
    colorLabel: "Style",
    colors: [
      { name: "Poke Ball Keychain", hex: "#D7262B", hex2: "#F4F4F6" },
      { name: "Poke Ball Clicker", hex: "#D7262B", hex2: "#F4F4F6", price: 90 },
      { name: "Great Ball Clicker", hex: "#1F5FD1", hex2: "#F4F4F6", price: 90 },
    ],
    options: [],
  },
  {
    // Design: "Stan-lee - Tumbler shaped lip balm holder keychain" by 3dprintifer
    // https://www.printables.com/model/933806 (non-commercial, commercial license on Patreon)
    id: "stanley-cup-keychain",
    name: "Stanley Cup Keychain",
    price: 80,
    description: "A tiny tumbler keychain that holds your lip balm, with a snap-on lid and handle.",
    art: "tumbler",
    images: [],
    colors: ["Baby Blue", "Dark Green", "Violet", "Black"],
    options: [],
  },
  {
    // Design: "Portachiavi Spotify personalizzabile" by Image to Keychain
    // https://makerworld.com/en/models/1071989 (Standard Digital File License)
    // Workflow: make the code at spotifycodes.com from the customer's link,
    // then import it in MakerWorld Maker Lab as described on the model page.
    id: "spotify-code-keychain",
    name: "Spotify Code Keychain",
    price: 90,
    description: "Your song as a scannable code on a 75 mm keychain. Paste the Spotify link and we print its code.",
    art: "soundwave",
    images: [],
    badge: "Custom song",
    colors: ["Black", "White", "Baby Blue", "Pink", "Violet", "Red", "Green"],
    options: [
      { key: "song", type: "spotify", label: "Spotify song link", placeholder: "https://open.spotify.com/track/...", maxLength: 300, required: true },
      { key: "note", label: "Song name (if you have no link)", placeholder: "e.g. Song title - Artist", maxLength: 120, required: false },
    ],
  },
  {
    // Design: "The QuickDraw Keychain - Mini Pistol & Holster" by hyperfixed
    // https://makerworld.com/en/models/2234929 (Standard Digital File License,
    // commercial license on Patreon)
    id: "quickdraw-holster-keychain",
    name: "QuickDraw Holster Keychain",
    price: 120,
    description: "A mini pistol keychain in a belt-clip holster. Clip it on, draw your keys, holster them back.",
    art: "holster",
    images: [],
    colors: ["Black", "Space Grey", "Olive Green", "Sand Brown"],
    options: [
      { key: "mag", type: "choice", label: "Magazine", choices: ["Standard", "Extended"] },
    ],
  },
  {
    id: "custom-name-keychain",
    name: "Custom Name Keychain",
    price: 60,
    description: "Your name or any word, printed in two colors.",
    art: "tag",
    images: [],
    badge: "Popular",
    options: [
      { key: "text", label: "Name or text to print", placeholder: "e.g. Mazen", maxLength: 14, required: true },
    ],
  },
];

export default STORE_PRODUCTS;
