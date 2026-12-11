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
 *   - options:      Optional text fields the customer fills in before ordering.
 *   - badge:        Optional short label such as "New" or "Popular".
 *
 * Prices below are placeholders. Update them to your real prices.
 */

/** Filament colors offered in the store. Add or remove freely. */
export const STORE_COLORS = [
  { name: "Orange", hex: "#FF8000" },
  { name: "Red", hex: "#E5322D" },
  { name: "Pink", hex: "#F27BB0" },
  { name: "Purple", hex: "#8A4FD8" },
  { name: "Blue", hex: "#2E6FE8" },
  { name: "Teal", hex: "#14A8A0" },
  { name: "Green", hex: "#34B35A" },
  { name: "Yellow", hex: "#F5C518" },
  { name: "White", hex: "#F4F4F6" },
  { name: "Silver", hex: "#B8BCC4" },
  { name: "Gray", hex: "#6E727A" },
  { name: "Black", hex: "#26272B" },
];

const STORE_PRODUCTS = [
  {
    // Design: "Stainless Katana Sword (Print in Place)" by Mr_Andre on MakerWorld
    // https://makerworld.com/en/models/1033319
    // License: MakerWorld Standard Digital File License (no selling without the
    // designer's permission; commercial access is offered via patreon.com/Mr_Andre).
    id: "collapsible-sword",
    name: "Collapsible Katana",
    price: 250,
    description: "Print-in-place katana with a curved telescoping blade that slides out with a flick and collapses back into the handle. Display piece, not a toy for young kids.",
    art: "sword",
    images: [],
    colors: ["Silver", "Black", "White", "Red", "Blue", "Purple", "Gray"],
    badge: "New",
    options: [],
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
  {
    id: "pokeball-keychain",
    name: "Pokeball Keychain",
    price: 70,
    description: "Mini catch-ball keychain with a smooth two-tone finish.",
    art: "sphere",
    images: [],
    options: [],
  },
  {
    id: "stanley-cup-keychain",
    name: "Stanley Cup Keychain",
    price: 80,
    description: "A tiny tumbler with handle, sized for your keys.",
    art: "tumbler",
    images: [],
    options: [],
  },
  {
    id: "spotify-code-keychain",
    name: "Spotify Code Keychain",
    price: 90,
    description: "A scannable song code on a keychain. Tell us the song and we print its code.",
    art: "soundwave",
    images: [],
    badge: "Custom song",
    options: [
      { key: "song", label: "Song name and artist (or link)", placeholder: "e.g. Song title - Artist", maxLength: 160, required: true },
    ],
  },
];

export default STORE_PRODUCTS;
