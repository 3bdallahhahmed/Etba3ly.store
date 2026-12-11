/**
 * Ready-made store catalog.
 *
 * HOW TO ADD A PRODUCT
 * Copy one of the objects below, give it a unique `id`, and edit the fields:
 *   - name:         Title shown on the card.
 *   - price:        Price in EGP (number). Shown under the product.
 *   - description:  One or two short sentences.
 *   - image:        Optional photo. Drop the file in `public/store/` and set
 *                   e.g. "store/name-keychain.jpg". Leave "" to use the
 *                   built-in placeholder illustration chosen by `art`.
 *   - art:          Placeholder illustration when there is no image.
 *                   One of: "tag", "sphere", "tumbler", "soundwave", "sword", "cube".
 *   - options:      Optional text fields the customer fills in before ordering
 *                   (for example the name to print, or a song).
 *   - badge:        Optional short label such as "New" or "Popular".
 *
 * Prices below are placeholders. Update them to your real prices.
 */
const STORE_PRODUCTS = [
  {
    id: "custom-name-keychain",
    name: "Custom Name Keychain",
    price: 60,
    description: "Your name or any word, printed in two colors.",
    image: "",
    art: "tag",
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
    image: "",
    art: "sphere",
    options: [],
  },
  {
    id: "stanley-cup-keychain",
    name: "Stanley Cup Keychain",
    price: 80,
    description: "A tiny tumbler with handle, sized for your keys.",
    image: "",
    art: "tumbler",
    options: [
      { key: "color", label: "Preferred color", placeholder: "e.g. Pink", maxLength: 20, required: false },
    ],
  },
  {
    id: "spotify-code-keychain",
    name: "Spotify Code Keychain",
    price: 90,
    description: "A scannable song code on a keychain. Tell us the song and we print its code.",
    image: "",
    art: "soundwave",
    badge: "Custom song",
    options: [
      { key: "song", label: "Song name and artist (or link)", placeholder: "e.g. Song title - Artist", maxLength: 160, required: true },
    ],
  },
  {
    id: "collapsible-sword",
    name: "Collapsible Sword",
    price: 250,
    description: "Print-in-place telescoping sword that slides out with a flick.",
    image: "",
    art: "sword",
    options: [],
  },
];

export default STORE_PRODUCTS;
