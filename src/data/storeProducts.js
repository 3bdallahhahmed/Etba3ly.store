// Ready-made store catalog defaults & normalization helpers.
// Zero emojis.

export const DEFAULT_STORE_COLORS = [
  { name: 'Black', hex: '#1F2023' },
  { name: 'White', hex: '#F4F4F6' },
  { name: 'Silver', hex: '#B8BCC4' },
  { name: 'Red', hex: '#D7262B' },
  { name: 'Orange', hex: '#FF7A12' },
  { name: 'Yellow', hex: '#F7D21E' },
  { name: 'Violet', hex: '#7B4FC9' },
  { name: 'Purple', hex: '#6A2C91' },
  { name: 'Blue', hex: '#1F5FD1' },
  { name: 'Baby Blue', hex: '#9CCFF0' },
  { name: 'Turquoise', hex: '#1BB5B0' },
  { name: 'Dark Green', hex: '#1F4D35' },
];

export const STORE_COLORS = DEFAULT_STORE_COLORS;

export const DEFAULT_STORE_SETTINGS = {
  enabled: true,
  store_title: 'Ready-Made Prints',
  store_subtitle: 'Printed in-house on campus at fixed prices. Pick your colors and place your order directly.',
  entry_store_title: 'Ready-Made Shop',
  entry_store_desc: 'Keychains, desk gear, and gifts at fixed EGP prices.',
  entry_custom_title: 'Custom 3D Print',
  entry_custom_desc: 'Upload an STL or 3MF file for an instant per-gram quote.',
};

export const DEFAULT_STORE_PRODUCTS = [
  {
    id: 'collapsible-sword',
    name: 'Collapsible Katana',
    price: 250,
    description: 'Print-in-place katana with a telescoping blade that slides out and retracts into the handle.',
    art: 'sword',
    badge: 'New',
    in_stock: true,
    visible: true,
    useBuiltInRenders: true,
    photos: {
      files: [
        'store/collapsible-sword/photo-1.webp',
        'store/collapsible-sword/photo-2.webp',
        'store/collapsible-sword/photo-3.webp',
      ],
      credit: 'Mr_Andre / MakerWorld',
    },
    images: [],
    renders: {
      dir: 'store/collapsible-sword',
      views: [
        { id: 'hero', label: 'Extended' },
        { id: 'detail', label: 'Handle' },
        { id: 'collapsed', label: 'Collapsed' },
      ],
      layers: ['blade', 'handle'],
      renderedColors: {
        blade: ['red', 'silver', 'black', 'white', 'blue', 'violet', 'purple', 'orange', 'yellow', 'turquoise'],
        handle: ['black', 'red', 'white', 'silver', 'blue', 'violet', 'purple', 'dark-green'],
      },
    },
    parts: [
      {
        key: 'blade',
        label: 'Blade color',
        colors: ['Red', 'Silver', 'Black', 'White', 'Blue', 'Violet', 'Purple', 'Orange', 'Yellow', 'Turquoise'],
      },
      {
        key: 'handle',
        label: 'Handle color',
        colors: ['Black', 'Red', 'White', 'Silver', 'Blue', 'Violet', 'Purple', 'Dark Green'],
      },
    ],
    options: [
      {
        key: 'size',
        type: 'choice',
        label: 'Size',
        choices: [
          { label: 'Small (75%)', price: 180 },
          { label: 'Standard (100%)', price: 250 },
          { label: 'Large (125%)', price: 350 },
        ],
        default: 1,
      },
    ],
  },
  {
    id: 'pokeball-keychain',
    name: 'Pokeball Keychain',
    price: 70,
    description: 'Mini Pokeball keychain that opens and closes, or the clicker version with a mechanical switch inside.',
    art: 'sphere',
    in_stock: true,
    visible: true,
    photos: {
      files: [
        'store/pokeball-keychain/photo-1.webp',
        'store/pokeball-keychain/photo-2.webp',
        'store/pokeball-keychain/photo-3.webp',
      ],
      credit: 'MakerWorld designers',
    },
    images: [],
    colorLabel: 'Style',
    colors: [
      { name: 'Poke Ball Keychain', hex: '#D7262B', hex2: '#F4F4F6', price: 70 },
      { name: 'Poke Ball Clicker', hex: '#D7262B', hex2: '#F4F4F6', price: 90 },
      { name: 'Great Ball Clicker', hex: '#1F5FD1', hex2: '#F4F4F6', price: 90 },
    ],
    options: [],
  },
  {
    id: 'stanley-cup-keychain',
    name: 'Stanley Cup Keychain',
    price: 80,
    description: 'Mini tumbler keychain with a snap-on lid and handle sized to hold a standard lip balm.',
    art: 'tumbler',
    in_stock: true,
    visible: true,
    useBuiltInRenders: true,
    photos: {
      files: ['store/stanley-cup-keychain/photo-1.webp'],
      credit: '3dprintifer / Printables',
    },
    images: [],
    renders: {
      dir: 'store/stanley-cup-keychain',
      views: [
        { id: 'front', label: 'Front' },
        { id: 'side', label: 'Side' },
        { id: 'top', label: 'Top' },
      ],
      layers: ['body'],
      fixed: ['ring'],
      renderedColors: {
        body: ['baby-blue', 'dark-green', 'violet', 'black'],
      },
    },
    colors: ['Baby Blue', 'Dark Green', 'Violet', 'Black'],
    options: [],
  },
  {
    id: 'spotify-code-keychain',
    name: 'Spotify Code Keychain',
    price: 90,
    description: 'Scannable Spotify song code on a 75 mm keychain. Paste a link or type your song and artist.',
    art: 'soundwave',
    badge: 'Custom',
    in_stock: true,
    visible: true,
    photos: {
      files: [
        'store/spotify-code-keychain/photo-1.webp',
        'store/spotify-code-keychain/photo-2.webp',
      ],
      credit: 'Image to Keychain / MakerWorld',
    },
    images: [],
    colors: ['Black', 'White', 'Baby Blue', 'Violet', 'Red', 'Turquoise', 'Yellow'],
    options: [
      {
        key: 'song',
        type: 'spotify_or_text',
        label: 'Spotify link or song + artist',
        placeholder: 'Paste Spotify link or type Song - Artist',
        maxLength: 300,
        required: true,
      },
    ],
  },
  {
    id: 'quickdraw-holster-keychain',
    name: 'QuickDraw Holster Keychain',
    price: 120,
    description: 'Mini pistol keychain with a belt-clip holster. Draw your keys and snap them back in.',
    art: 'holster',
    in_stock: true,
    visible: true,
    useBuiltInRenders: true,
    photos: {
      files: [
        'store/quickdraw-holster-keychain/photo-1.webp',
        'store/quickdraw-holster-keychain/photo-2.webp',
        'store/quickdraw-holster-keychain/photo-3.webp',
      ],
      credit: 'hyperfixed / MakerWorld',
    },
    images: [],
    renders: {
      dir: 'store/quickdraw-holster-keychain',
      views: [
        { id: 'pair', label: 'Pistol and holster' },
        { id: 'angle', label: 'Angle' },
        { id: 'extended', label: 'Extended magazine' },
      ],
      layers: ['body'],
      renderedColors: {
        body: ['black', 'dark-green', 'silver', 'white'],
      },
    },
    colors: ['Black', 'Dark Green', 'Silver', 'White'],
    options: [
      {
        key: 'mag',
        type: 'choice',
        label: 'Magazine',
        choices: ['Standard', 'Extended'],
      },
    ],
  },
  {
    id: 'samurai-incense-holder',
    name: 'Samurai Sword Incense Holder',
    price: 200,
    description: 'Samurai figure on an ash-catcher tray. The incense stick sits in the raised sword.',
    art: 'sword',
    in_stock: true,
    visible: true,
    photos: {
      files: [
        'store/samurai-incense-holder/photo-1.webp',
        'store/samurai-incense-holder/photo-2.webp',
      ],
      credit: 'SlowPrints3D / MakerWorld',
    },
    images: [],
    parts: [
      { key: 'blade', label: 'Sword color', colors: ['Silver', 'Red', 'Black', 'White'] },
      { key: 'handle', label: 'Figure and tray color', colors: ['Black', 'Red', 'White', 'Dark Green'] },
    ],
    options: [],
  },
  {
    id: 'custom-name-keychain',
    name: 'Custom Name Keychain',
    price: 60,
    description: 'Custom two-color keychain with your name or short word.',
    art: 'tag',
    badge: 'Popular',
    in_stock: true,
    visible: true,
    images: [],
    parts: [
      { key: 'base', label: 'Base color', colors: ['Black', 'White', 'Silver', 'Red', 'Orange', 'Blue', 'Baby Blue', 'Dark Green'] },
      { key: 'text_color', label: 'Letters color', colors: ['White', 'Black', 'Orange', 'Red', 'Yellow', 'Silver', 'Baby Blue'] },
    ],
    options: [
      {
        key: 'text',
        type: 'text',
        label: 'Name or word to print',
        placeholder: 'e.g. Mazen',
        maxLength: 14,
        required: true,
      },
    ],
  },
];

const BUILT_IN_BY_ID = Object.fromEntries(DEFAULT_STORE_PRODUCTS.map((p) => [p.id, p]));

export function cloneStoreCatalogDefaults() {
  return JSON.parse(
    JSON.stringify({
      settings: DEFAULT_STORE_SETTINGS,
      colors: DEFAULT_STORE_COLORS,
      products: DEFAULT_STORE_PRODUCTS,
    })
  );
}

/**
 * Safely merges saved store_config (from DB or localStorage) with built-in defaults
 * and preserves built-in layered 3D renders unless explicitly disabled.
 */
export function normalizeStoreConfig(rawStoreConfig) {
  const defaults = cloneStoreCatalogDefaults();
  if (!rawStoreConfig || typeof rawStoreConfig !== 'object') {
    return defaults;
  }

  const settings = {
    ...defaults.settings,
    ...(rawStoreConfig.settings && typeof rawStoreConfig.settings === 'object' ? rawStoreConfig.settings : {}),
  };

  const rawColors = Array.isArray(rawStoreConfig.colors) && rawStoreConfig.colors.length > 0
    ? rawStoreConfig.colors
    : defaults.colors;
  const colors = rawColors
    .map((c) => {
      if (typeof c === 'string') {
        const found = defaults.colors.find((d) => d.name.toLowerCase() === c.toLowerCase());
        return found || { name: c, hex: '#64748b' };
      }
      if (c && typeof c === 'object' && c.name) {
        return { name: String(c.name), hex: c.hex || '#64748b' };
      }
      return null;
    })
    .filter(Boolean);

  const rawProducts = Array.isArray(rawStoreConfig.products)
    ? rawStoreConfig.products
    : defaults.products;

  const products = rawProducts
    .filter((p) => p && typeof p === 'object' && p.id && p.name)
    .map((p) => {
      const builtIn = BUILT_IN_BY_ID[p.id];
      const useBuiltInRenders = p.useBuiltInRenders !== false;
      const renders = p.renders || (useBuiltInRenders && builtIn?.renders ? builtIn.renders : undefined);
      return {
        ...p,
        price: Number(p.price) || 0,
        in_stock: p.in_stock !== false,
        visible: p.visible !== false,
        useBuiltInRenders,
        ...(renders ? { renders } : {}),
      };
    });

  return {
    settings,
    colors: colors.length > 0 ? colors : defaults.colors,
    products,
  };
}

export default DEFAULT_STORE_PRODUCTS;
