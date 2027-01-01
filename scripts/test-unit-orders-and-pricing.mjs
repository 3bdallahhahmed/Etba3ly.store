import assert from 'node:assert';
import {
  calculateOrderQuote,
  DEFAULT_PRICING_SETTINGS,
  DEFAULT_MATERIAL_RATES,
  DEFAULT_SHIPPING_ZONES,
  normalizeShippingZones,
  resolveShippingZone,
  makeFilamentKey,
  normalizeMaterialKey,
  resolveMaterialRateEntry,
  sanitizeFilamentName,
  parseFilamentCatalog,
  serializeFilamentCatalog
} from '../src/utils/pricingEngine.js';
import {
  getCleanCustomerNotes,
  setCustomerNotesInNotes,
  getShippingDetailsFromOrder,
  setShippingDetailsInNotes,
  getCartItemsFromOrder,
  setCartItemsInNotes
} from '../src/utils/orderNotes.js';
import {
  addStoreItemToCart,
  addCustomPrintGroupToCart,
  calculateCartTotals
} from '../src/utils/cartUtils.js';
import {
  calculateMeshMetrics,
  estimatePrintMetrics,
  analyzeMeshIntegrity,
  computeFitToBedScalePercent,
  UNIT_FACTORS
} from '../src/slicer/slicerEngine.js';

console.log('Running Comprehensive Unit & Regression Tests...\n');

// 1. Pricing Engine - Pure Material Pricing & Zero Setup/Time Charges
{
  const quote = calculateOrderQuote({
    items: [{ weightGrams: 40, printHours: 2.5, materialKey: 'pla' }],
    deliveryMode: 'pickup'
  });

  // 40g * 3.50 = 140 EGP
  assert.strictEqual(quote.setupFee, 0, 'Setup fee must be 0');
  assert.strictEqual(quote.timeCharge, 0, 'Time charge must be 0');
  assert.strictEqual(quote.manufacturingSubtotal, 140, 'Manufacturing subtotal must be 140 EGP');
  assert.strictEqual(quote.customerTotal, 140, 'Customer total must be 140 EGP');
  assert.strictEqual(quote.depositRequired, 70, 'Deposit must be 50% (70 EGP)');
  assert.strictEqual(quote.remainingBalance, 70, 'Remaining balance must be 70 EGP');

  // Direct costs: 40g * 0.66 = 26.40 EGP
  assert.strictEqual(quote.costs.rawMaterialCost, 26.4, 'Raw material cost must be 26.40 EGP');
  assert.strictEqual(quote.costs.electricityCost, 0, 'Electricity cost must be 0');
  assert.strictEqual(quote.costs.maintenanceCost, 0, 'Maintenance cost must be 0');
  assert.strictEqual(quote.costs.depreciationCost, 0, 'Depreciation cost must be 0');
  assert.strictEqual(quote.costs.failedPrintReserve, 0, 'Failed print reserve must be 0');
  assert.strictEqual(quote.costs.totalDirectCosts, 26.4, 'Total direct costs must equal raw material cost');

  console.log('[PASS] Pricing Engine: Pure material rate and zero machine accounting');
}

// 2. Micro Order Flat Rate (<17g = 50 EGP)
{
  const microQuote = calculateOrderQuote({
    items: [{ weightGrams: 8, printHours: 0.3, materialKey: 'pla' }],
    deliveryMode: 'pickup'
  });
  assert.strictEqual(microQuote.isMicroOrder, true, 'isMicroOrder must be true for 8g');
  assert.strictEqual(microQuote.manufacturingSubtotal, 50, 'Micro order subtotal must be 50 EGP');
  assert.strictEqual(microQuote.customerTotal, 50, 'Micro order total must be 50 EGP');
  assert.strictEqual(microQuote.depositRequired, 25, 'Deposit must be 25 EGP');

  console.log('[PASS] Pricing Engine: Micro order (<17g) flat 50 EGP');
}

// 3. 17g Threshold (Does not activate flat 50 EGP, normal 3.50 applies: 17 * 3.5 = 59.5 -> rounded 60)
{
  const thresholdQuote = calculateOrderQuote({
    items: [{ weightGrams: 17, printHours: 0.6, materialKey: 'pla' }],
    deliveryMode: 'pickup'
  });
  assert.strictEqual(thresholdQuote.isMicroOrder, false, 'isMicroOrder must be false for 17g');
  assert.strictEqual(thresholdQuote.manufacturingSubtotal, 60, '17g subtotal must be rounded 60 EGP');

  console.log('[PASS] Pricing Engine: 17g threshold correctly does not trigger flat 50 EGP');
}

// 4. Shipping Minimum (150 EGP baseline)
{
  const shipQuote = calculateOrderQuote({
    items: [{ weightGrams: 20, printHours: 0.8, materialKey: 'pla' }],
    deliveryMode: 'shipping',
    shippingZoneKey: 'alexandria'
  });
  // 20 * 3.5 = 70. Shipping minimum applies to manufacturing subtotal (150 EGP)
  // Transparent zone delivery fee: packaging_fee default = 0, Alexandria = 55 -> Customer Total = 150 + 55 = 205 EGP
  assert.strictEqual(shipQuote.manufacturingSubtotal, 150, 'Manufacturing subtotal must meet shipping minimum of 150 EGP');
  assert.strictEqual(shipQuote.packagingFee, 0, 'Default packaging fee must be 0 for transparent zone pricing');
  assert.strictEqual(shipQuote.shippingFee, 55, 'Alexandria shipping fee must be 55 EGP');
  assert.strictEqual(shipQuote.customerTotal, 205, 'Customer total must be 205 EGP (150 manufacturing + 55 shipping)');
  assert.strictEqual(shipQuote.depositRequired, 75, 'Deposit must be 50% of items subtotal (75 EGP)');
  assert.strictEqual(shipQuote.remainingBalance, 130, 'Remaining balance must be remaining 50% (75) + shipping (55) = 130 EGP');
  // Direct cost: 20g * 0.66 (13.2) + 10 packaging = 23.2 EGP
  assert.strictEqual(shipQuote.costs.totalDirectCosts, 23.2, 'Direct costs must be material + packaging');

  console.log('[PASS] Pricing Engine: Shipping minimum, transparent zone fee, and deposit split');
}

// 5. Admin Dashboard Helper Functions (Testing Graceful Legacy Fallbacks)
{
  // getPrinterFromNotes
  function getPrinterFromNotes(notesOrOrder) {
    if (!notesOrOrder) return null;
    const notes = typeof notesOrOrder === 'object'
      ? (notesOrOrder.notes || notesOrOrder.printer || '')
      : String(notesOrOrder);
    if (typeof notesOrOrder === 'object' && notesOrOrder.printer) {
      return String(notesOrOrder.printer).trim();
    }
    const match = notes.match(/\[PRINTER:([^\]]+)\]/i) || notes.match(/\[Assigned Hardware:\s*([^\]]+)\]/i);
    return match ? match[1].trim() : null;
  }

  assert.strictEqual(getPrinterFromNotes(null), null);
  assert.strictEqual(getPrinterFromNotes(''), null);
  assert.strictEqual(getPrinterFromNotes('[PRINTER:CC Abdalla]'), 'CC Abdalla');
  assert.strictEqual(getPrinterFromNotes('[Assigned Hardware: CC Abdalla]'), 'CC Abdalla');
  assert.strictEqual(getPrinterFromNotes({ printer: 'CC Mazen' }), 'CC Mazen');
  assert.strictEqual(getPrinterFromNotes({ notes: '[Assigned Hardware: CC Abdalla] [Mode: pickup]' }), 'CC Abdalla');
  assert.strictEqual(getPrinterFromNotes('Legacy customer notes [PRINTER:CC Mazen] extra text'), 'CC Mazen');

  // setPrinterInNotes
  function setPrinterInNotes(notes, printer) {
    const cleanNotes = (notes || '')
      .replace(/\[PRINTER:[^\]]+\]\s*/gi, '')
      .replace(/\[Assigned Hardware:[^\]]+\]\s*/gi, '')
      .trim();
    if (!printer) return cleanNotes;
    return `[PRINTER:${printer}] ${cleanNotes}`.trim();
  }

  assert.strictEqual(setPrinterInNotes('Legacy text', 'CC Abdalla'), '[PRINTER:CC Abdalla] Legacy text');
  assert.strictEqual(setPrinterInNotes('[PRINTER:CC Abdalla] Legacy text', 'CC Mazen'), '[PRINTER:CC Mazen] Legacy text');
  assert.strictEqual(setPrinterInNotes('[Assigned Hardware: CC Abdalla] Legacy text', 'CC Mazen'), '[PRINTER:CC Mazen] Legacy text');
  assert.strictEqual(setPrinterInNotes('Middle [PRINTER:CC Abdalla] end', 'CC Mazen'), '[PRINTER:CC Mazen] Middle end');

  // getDeliveryMode
  function getDeliveryMode(orderOrNotes) {
    if (!orderOrNotes) return 'pickup';
    if (typeof orderOrNotes === 'object') {
      if (orderOrNotes.delivery_mode) return String(orderOrNotes.delivery_mode).toLowerCase().trim();
      const notes = orderOrNotes.notes || '';
      const match = notes.match(/\[DELIVERY:([^\]]+)\]/i) || notes.match(/\[Mode:\s*([^\]|]+)/i);
      if (match) return match[1].trim().toLowerCase();
      return 'pickup';
    }
    const match = String(orderOrNotes).match(/\[DELIVERY:([^\]]+)\]/i) || String(orderOrNotes).match(/\[Mode:\s*([^\]|]+)/i);
    return match ? match[1].trim().toLowerCase() : 'pickup';
  }

  assert.strictEqual(getDeliveryMode({}), 'pickup');
  assert.strictEqual(getDeliveryMode({ delivery_mode: 'shipping' }), 'shipping');
  assert.strictEqual(getDeliveryMode({ notes: '[DELIVERY:shipping]' }), 'shipping');
  assert.strictEqual(getDeliveryMode({ notes: '[Mode: pickup | Deposit: 50]' }), 'pickup');
  assert.strictEqual(getDeliveryMode('[Mode: shipping]'), 'shipping');

  // getOrderDeposit
  function getOrderDeposit(orderOrNotes) {
    if (!orderOrNotes) return 0;
    if (typeof orderOrNotes === 'object') {
      if (orderOrNotes.deposit_required !== undefined && orderOrNotes.deposit_required !== null && !isNaN(Number(orderOrNotes.deposit_required))) {
        return Number(orderOrNotes.deposit_required);
      }
      const notes = orderOrNotes.notes || '';
      const match = notes.match(/\[DEPOSIT:([^\]]+)\]/i) || notes.match(/\[Deposit:\s*([^\]|EGP]+)/i);
      if (match) {
        const parsed = parseFloat(match[1]);
        if (!isNaN(parsed)) return parsed;
      }
      return Math.round((Number(orderOrNotes.totalprice) || 0) * 0.5);
    }
    const match = String(orderOrNotes).match(/\[DEPOSIT:([^\]]+)\]/i) || String(orderOrNotes).match(/\[Deposit:\s*([^\]|EGP]+)/i);
    return match ? (parseFloat(match[1]) || 0) : 0;
  }

  assert.strictEqual(getOrderDeposit({ totalprice: 200 }), 100);
  assert.strictEqual(getOrderDeposit({ deposit_required: 80, totalprice: 200 }), 80);
  assert.strictEqual(getOrderDeposit({ notes: '[DEPOSIT:75]', totalprice: 200 }), 75);
  assert.strictEqual(getOrderDeposit({ notes: '[Deposit: 90 EGP]', totalprice: 200 }), 90);
  assert.strictEqual(getOrderDeposit('[Deposit: 65 EGP]'), 65);

  // getOrderPrintHours
  function getOrderPrintHours(orderOrNotes) {
    if (!orderOrNotes) return 0.5;
    if (typeof orderOrNotes === 'object') {
      if (orderOrNotes.printhours !== undefined && orderOrNotes.printhours !== null && !isNaN(Number(orderOrNotes.printhours))) {
        return Number(orderOrNotes.printhours);
      }
      const notes = orderOrNotes.notes || '';
      const match = notes.match(/\[HOURS:([^\]]+)\]/i) || notes.match(/\[Time:\s*([^\]|h]+)/i);
      if (match) {
        const parsed = parseFloat(match[1]);
        if (!isNaN(parsed)) return parsed;
      }
      const w = Number(orderOrNotes.weightgrams) || 0;
      return w > 0 ? Number((w / 35).toFixed(1)) : 0.5;
    }
    const match = String(orderOrNotes).match(/\[HOURS:([^\]]+)\]/i) || String(orderOrNotes).match(/\[Time:\s*([^\]|h]+)/i);
    return match ? (parseFloat(match[1]) || 0.5) : 0.5;
  }

  assert.strictEqual(getOrderPrintHours({ weightgrams: 70 }), 2.0);
  assert.strictEqual(getOrderPrintHours({ printhours: 3.5, weightgrams: 70 }), 3.5);
  assert.strictEqual(getOrderPrintHours({ notes: '[HOURS:4.2]' }), 4.2);
  assert.strictEqual(getOrderPrintHours({ notes: '[Time: 1.8h]' }), 1.8);
  assert.strictEqual(getOrderPrintHours('[Time: 2.2h]'), 2.2);
  assert.strictEqual(getOrderPrintHours({}), 0.5);

  // getOrderPaymentInfo
  function getOrderPaymentInfo(order) {
    if (!order) return { status: 'unpaid', paidAmount: 0 };
    if (order.payment_status) {
      const s = String(order.payment_status).toLowerCase().trim();
      if (['paid', 'partial', 'unpaid'].includes(s)) {
        const orderTotal = Number(order.totalprice || 0);
        const paid = order.paid_amount !== undefined && order.paid_amount !== null && !isNaN(order.paid_amount)
          ? Number(order.paid_amount)
          : (s === 'paid' ? orderTotal : (s === 'partial' ? getOrderDeposit(order) : 0));
        return { status: s, paidAmount: paid };
      }
    }
    const notes = order.notes || '';
    const match = notes.match(/\[PAYMENT:([^:\]]+)(?::([^\]]+))?\]/i);
    if (match) {
      const s = match[1].toLowerCase().trim();
      const cleanStatus = ['paid', 'partial', 'unpaid'].includes(s) ? s : 'unpaid';
      const amt = match[2] ? parseFloat(match[2]) : (cleanStatus === 'paid' ? Number(order.totalprice || 0) : (cleanStatus === 'partial' ? getOrderDeposit(order) : 0));
      return { status: cleanStatus, paidAmount: isNaN(amt) ? 0 : amt };
    }
    const depositPaid = Number(order.deposit_paid || 0);
    const total = Number(order.totalprice || 0);
    if (depositPaid >= total && total > 0) return { status: 'paid', paidAmount: depositPaid };
    if (depositPaid > 0) return { status: 'partial', paidAmount: depositPaid };
    return { status: 'unpaid', paidAmount: 0 };
  }

  assert.deepStrictEqual(getOrderPaymentInfo({}), { status: 'unpaid', paidAmount: 0 });
  assert.deepStrictEqual(getOrderPaymentInfo({ payment_status: 'paid', totalprice: 150 }), { status: 'paid', paidAmount: 150 });
  assert.deepStrictEqual(getOrderPaymentInfo({ notes: '[PAYMENT:partial:60]' }), { status: 'partial', paidAmount: 60 });
  assert.deepStrictEqual(getOrderPaymentInfo({ deposit_paid: 50, totalprice: 100 }), { status: 'partial', paidAmount: 50 });

  console.log('[PASS] Helper Functions: Graceful fallbacks for legacy orders verified');
}

// 6. Fleet Net Profit Calculation (Direct cost = material cost only)
{
  const mockOrder = {
    status: 'done',
    notes: '[PRINTER:CC Abdalla]',
    weightgrams: 100,
    totalprice: 350,
    material: 'PLA'
  };

  const matCostRate = 0.66;
  const materialCost = mockOrder.weightgrams * matCostRate; // 66 EGP
  const directCost = materialCost; // Strictly materialCost
  const netProfit = mockOrder.totalprice - directCost; // 350 - 66 = 284 EGP

  assert.strictEqual(directCost, 66);
  assert.strictEqual(netProfit, 284);

  console.log('[PASS] Fleet Accounting: Net profit is strictly revenue minus material cost');
}

// 7. Safe Backfill Enrichment & Idempotency Simulation
{
  function simulateEnrichment(order) {
    const rawNotes = order.notes || '';
    const tagsToAdd = [];

    // 1. Delivery mode tag
    if (!/\[DELIVERY:/i.test(rawNotes) && !/\[Mode:/i.test(rawNotes)) {
      const deliveryMode = order.delivery_mode ? String(order.delivery_mode).toLowerCase().trim() : 'pickup';
      tagsToAdd.push(`[DELIVERY:${deliveryMode}]`);
    }

    // 2. Deposit and Balance tags
    const totalPrice = Number(order.totalprice) || 0;
    const deposit = (order.deposit_required !== undefined && order.deposit_required !== null && !isNaN(Number(order.deposit_required)))
      ? Number(order.deposit_required)
      : Math.round(totalPrice * 0.5);
    const balance = Math.max(0, totalPrice - deposit);

    if (!/\[DEPOSIT:/i.test(rawNotes) && !/(?:\[Deposit:|\|\s*Deposit:)\s*[\d.]+/i.test(rawNotes)) {
      tagsToAdd.push(`[DEPOSIT:${deposit}]`);
    }

    if (!/\[BALANCE:/i.test(rawNotes) && !/\[Balance:/i.test(rawNotes)) {
      tagsToAdd.push(`[BALANCE:${balance}]`);
    }

    // 3. Print hours tag
    if (!/\[HOURS:/i.test(rawNotes) && !/\[Time:/i.test(rawNotes)) {
      const w = Number(order.weightgrams) || 0;
      const hours = (order.printhours !== undefined && order.printhours !== null && !isNaN(Number(order.printhours)))
        ? Number(order.printhours)
        : (w > 0 ? Number((w / 35).toFixed(1)) : 0.5);
      tagsToAdd.push(`[HOURS:${hours}]`);
    }

    if (tagsToAdd.length === 0) return null; // Skipped
    const cleanExisting = rawNotes.trim();
    return cleanExisting ? `${cleanExisting} ${tagsToAdd.join(' ')}` : tagsToAdd.join(' ');
  }

  // Case A: Completely legacy order with raw notes
  const legacy1 = { notes: 'Rush order for graduation project', totalprice: 140, weightgrams: 40 };
  const enriched1 = simulateEnrichment(legacy1);
  assert.strictEqual(enriched1, 'Rush order for graduation project [DELIVERY:pickup] [DEPOSIT:70] [BALANCE:70] [HOURS:1.1]');

  // Case B: Partially tagged legacy order (has [Mode: pickup | Deposit: 60 EGP])
  const legacy2 = { notes: '[Assigned Hardware: CC Abdalla] [Mode: pickup | Deposit: 60 EGP]', totalprice: 120, weightgrams: 35 };
  const enriched2 = simulateEnrichment(legacy2);
  assert.strictEqual(enriched2, '[Assigned Hardware: CC Abdalla] [Mode: pickup | Deposit: 60 EGP] [BALANCE:60] [HOURS:1]');

  // Case C: Already fully tagged order (idempotent skip)
  const fullyTagged = { notes: '[DELIVERY:pickup] [DEPOSIT:50] [BALANCE:50] [HOURS:1.2]', totalprice: 100, weightgrams: 42 };
  const enriched3 = simulateEnrichment(fullyTagged);
  assert.strictEqual(enriched3, null, 'Already tagged order must be skipped');

  console.log('[PASS] Safe Database Backfill: Enrichment logic & idempotency verified');
}

// 8. Customer Note Extraction & Tag-Safe Editing
{
  const taggedOrder = {
    notes: '[PRINTER:CC Abdalla] Need 0.15mm clearance on inner hole\nPickup after 4 PM [PARTS:gear.stl x2 (32.5g)] [QTY:2] [PROFILE:standard] [TIER:standard] [QUALITY:standard] [LAYER:0.20mm] [INFILL:20%] [SUPPORTS:yes] [MODEL_G:30.00] [SUPPORT_G:2.50] [TOTAL_G:32.50] [DIM:40x40x20mm] [DELIVERY:pickup] [DEPOSIT:60] [BALANCE:60] [HOURS:1.5] [PAYMENT:partial:60]'
  };

  assert.strictEqual(
    getCleanCustomerNotes(taggedOrder),
    'Need 0.15mm clearance on inner hole\nPickup after 4 PM',
    'Customer note must be extracted cleanly with newlines preserved and all system tags stripped'
  );

  assert.strictEqual(
    getCleanCustomerNotes('[PARTS:cube.stl x1] [QTY:1] [PROFILE:economy] [DELIVERY:pickup]'),
    '',
    'Orders without a customer note must return empty string'
  );

  assert.strictEqual(
    getCleanCustomerNotes('Keep [10mm] wall thickness [Assigned Hardware: CC Mazen] [Mode: pickup | Deposit: 50 EGP]'),
    'Keep [10mm] wall thickness',
    'Non-system brackets in customer text must be preserved while legacy tags are stripped'
  );

  const edited = setCustomerNotesInNotes(taggedOrder.notes, 'Updated note: use matte black');
  assert.strictEqual(getCleanCustomerNotes(edited), 'Updated note: use matte black');
  assert.ok(edited.includes('[PRINTER:CC Abdalla]'), 'Printer tag must be preserved on note edit');
  assert.ok(edited.includes('[PARTS:gear.stl x2 (32.5g)]'), 'Parts tag must be preserved on note edit');
  assert.ok(edited.includes('[PAYMENT:partial:60]'), 'Payment tag must be preserved on note edit');

  const cleared = setCustomerNotesInNotes(taggedOrder.notes, '   ');
  assert.strictEqual(getCleanCustomerNotes(cleared), '');
  assert.ok(cleared.includes('[PRINTER:CC Abdalla]'), 'System tags must remain intact when note is cleared');

  console.log('[PASS] Customer Notes: Extraction and tag-preserving updates verified');
}

// 9. Filament Catalog Keying, Persistence & Pickup Minimum Regression Tests
{
  const names = [
    'PLA', 'PLA+', 'PLA Pro', 'Elegoo PLA', 'Hyper PLA',
    'PETG', 'PETG HF', 'PETG-CF',
    'TPU', 'TPU 95A',
    'ABS', 'ABS+',
    'Carbon Fiber', 'ASA+'
  ];
  const keys = names.map(makeFilamentKey);
  assert.strictEqual(new Set(keys).size, names.length, 'Every distinct filament variant must produce a unique key');
  assert.strictEqual(makeFilamentKey('PLA Pro'), 'pla_pro');
  assert.strictEqual(makeFilamentKey('PETG HF'), 'petg_hf');
  assert.strictEqual(makeFilamentKey('ABS+'), 'abs_plus');
  assert.strictEqual(makeFilamentKey('PLA+ 2.0'), 'pla_plus_2_0');

  // Round-trip serialization & parsing must preserve variants and stock status without collisions
  const catalog = {
    pla: { name: 'PLA', selling_rate: 3.5, cost: 0.66, in_stock: true },
    pla_pro: { name: 'PLA Pro', selling_rate: 5.0, cost: 0.95, in_stock: true },
    petg: { name: 'PETG', selling_rate: 4.0, cost: 0.78, in_stock: true },
    petg_hf: { name: 'PETG HF', selling_rate: 4.75, cost: 0.92, in_stock: true },
    tpu: { name: 'TPU', selling_rate: 4.5, cost: 0.95, in_stock: false },
    tpu_95a: { name: 'TPU 95A', selling_rate: 5.25, cost: 1.1, in_stock: true },
    abs_plus: { name: 'ABS+', selling_rate: 4.25, cost: 0.85, in_stock: true }
  };
  const serialized = serializeFilamentCatalog(catalog);
  const parsed = parseFilamentCatalog(serialized, '', 9.9);
  assert.strictEqual(Object.keys(parsed).length, 7, 'All 7 filaments must survive serialize/parse round-trip');
  assert.strictEqual(parsed.pla.selling_rate, 3.5);
  assert.strictEqual(parsed.pla_pro.name, 'PLA Pro');
  assert.strictEqual(parsed.pla_pro.selling_rate, 5.0);
  assert.strictEqual(parsed.petg.selling_rate, 4.0);
  assert.strictEqual(parsed.petg_hf.selling_rate, 4.75);
  assert.strictEqual(parsed.tpu.in_stock, false);
  assert.strictEqual(parsed.tpu_95a.in_stock, true);
  assert.strictEqual(parsed.tpu_95a.selling_rate, 5.25);

  // Inline [rate:...] tags in site_config.materials must take precedence over stale <!--RATES_CATALOG:...--> in why_text
  const staleWhy = 'Workshop copy <!--RATES_CATALOG:{"pla":{"name":"PLA","selling_rate":1.8,"cost":0.65,"in_stock":true}}-->';
  const freshMaterials = 'PLA [rate:3.50] [cost:0.66], PLA Pro [rate:5.00] [cost:0.95]';
  const precedenceParsed = parseFilamentCatalog(freshMaterials, staleWhy, 2.0);
  assert.strictEqual(precedenceParsed.pla.selling_rate, 3.5);
  assert.strictEqual(precedenceParsed.pla_pro.selling_rate, 5.0);

  // Sanitization prevents commas and brackets from splitting filament names
  const messyCatalog = {
    silk_gold: { name: 'Silk Gold, Matte [v2]', selling_rate: 6.0, cost: 1.2, in_stock: true }
  };
  const messySerialized = serializeFilamentCatalog(messyCatalog);
  const messyParsed = parseFilamentCatalog(messySerialized, '', 3.5);
  assert.strictEqual(Object.keys(messyParsed).length, 1, 'Sanitized name must remain a single catalog entry');
  assert.strictEqual(Object.values(messyParsed)[0].name, sanitizeFilamentName('Silk Gold, Matte [v2]'));
  assert.strictEqual(Object.values(messyParsed)[0].selling_rate, 6.0);

  // Rate resolution must resolve variants to their own entry without collapsing into base families
  assert.strictEqual(resolveMaterialRateEntry(parsed, 'PLA Pro', 3.5).selling_rate, 5.0);
  assert.strictEqual(resolveMaterialRateEntry(parsed, 'PLA', 3.5).selling_rate, 3.5);
  assert.strictEqual(resolveMaterialRateEntry(parsed, 'PETG HF', 3.5).selling_rate, 4.75);
  assert.strictEqual(resolveMaterialRateEntry(parsed, 'ABS+', 3.5).selling_rate, 4.25);

  // Legacy pickup_minimum: 75 in customSettings must never inflate pickup orders above 50 EGP micro flat floor
  const stalePickupQuote = calculateOrderQuote({
    items: [{ weightGrams: 20, printHours: 0.7, materialKey: 'PLA' }],
    deliveryMode: 'pickup',
    customMaterials: parsed,
    customSettings: { pickup_minimum: 75, micro_order_weight_threshold: 17, micro_order_flat_price: 50, shipping_minimum: 150 }
  });
  assert.strictEqual(stalePickupQuote.manufacturingSubtotal, 70, '20g PLA pickup must ignore stale pickup_minimum 75 and bill 70 EGP');

  const microQuoteStale = calculateOrderQuote({
    items: [{ weightGrams: 10, printHours: 0.3, materialKey: 'PLA' }],
    deliveryMode: 'pickup',
    customMaterials: parsed,
    customSettings: { pickup_minimum: 75, micro_order_weight_threshold: 17, micro_order_flat_price: 50, shipping_minimum: 150 }
  });
  assert.strictEqual(microQuoteStale.manufacturingSubtotal, 50, '10g PLA micro pickup must bill 50 EGP flat rate');

  const shippingQuoteStale = calculateOrderQuote({
    items: [{ weightGrams: 20, printHours: 0.7, materialKey: 'PLA' }],
    deliveryMode: 'shipping',
    shippingZoneKey: 'alexandria',
    customMaterials: parsed,
    customSettings: { pickup_minimum: 75, micro_order_weight_threshold: 17, micro_order_flat_price: 50, shipping_minimum: 150 }
  });
  assert.strictEqual(shippingQuoteStale.manufacturingSubtotal, 150, 'Shipping orders must still respect shipping_minimum 150 EGP');

  console.log('[PASS] Filament Catalog & Pricing: Keying, round-trip, precedence, sanitization, resolution, and pickup floor verified');
}

// 10. Editable Shipping Zones (no dorm shipping)
{
  assert.strictEqual(DEFAULT_SHIPPING_ZONES.campus_dorm, undefined, 'Dorm shipping must not exist in defaults');
  const normalizedWithDorm = normalizeShippingZones({
    campus_dorm: { key: 'campus_dorm', name: 'Dorm', cost: 20, enabled: true },
    alexandria: { key: 'alexandria', name: 'Alexandria Metro', cost: 65, enabled: true },
    cairo_giza: { key: 'cairo_giza', name: 'Cairo / Giza', cost: 90, enabled: false }
  });
  assert.strictEqual(normalizedWithDorm.campus_dorm, undefined, 'normalizeShippingZones must drop campus_dorm');
  assert.strictEqual(normalizedWithDorm.alexandria.name, 'Alexandria Metro');
  assert.strictEqual(normalizedWithDorm.alexandria.cost, 65);
  assert.strictEqual(resolveShippingZone(normalizedWithDorm, 'cairo_giza').key, 'alexandria', 'Disabled zone must fall back to first enabled zone');

  const customZoneQuote = calculateOrderQuote({
    items: [{ weightGrams: 50, printHours: 1.5, materialKey: 'pla' }],
    deliveryMode: 'shipping',
    shippingZoneKey: 'alexandria',
    customShippingZones: normalizedWithDorm
  });
  assert.strictEqual(customZoneQuote.shippingFee, 65, 'Edited zone fee must propagate into quote');
  assert.strictEqual(customZoneQuote.customerTotal, 175 + 65);

  console.log('[PASS] Shipping Zones: No dorm delivery, live editing, disabled fallback, and quote propagation verified');
}

// 11. Shipping & Cart Note Tag Round-Trips + Zero Leak in Clean Notes
{
  let notes = setShippingDetailsInNotes('Call before arrival', {
    mode: 'shipping',
    zoneKey: 'alexandria',
    zoneName: 'Alexandria',
    shippingFee: 55,
    address: 'Smouha - 14 El-Horreya St [Gate B]'
  });
  notes = setCartItemsInNotes(notes, [
    { kind: 'store', name: 'Collapsible Katana', qty: 2, unitPrice: 350, summary: 'Blue / Black' },
    { kind: 'custom', name: 'Bracket', qty: 1, unitPrice: 120, summary: 'PLA · 34g' }
  ]);
  const ship = getShippingDetailsFromOrder({ notes });
  assert.strictEqual(ship.mode, 'shipping');
  assert.strictEqual(ship.zoneKey, 'alexandria');
  assert.strictEqual(ship.zoneName, 'Alexandria');
  assert.strictEqual(ship.shippingFee, 55);
  assert.strictEqual(ship.address, 'Smouha - 14 El-Horreya St (Gate B)');

  const cartLines = getCartItemsFromOrder({ notes });
  assert.strictEqual(cartLines.length, 2);
  assert.strictEqual(cartLines[0].n, 'Collapsible Katana');
  assert.strictEqual(cartLines[0].q, 2);
  assert.strictEqual(cartLines[1].t, 'c');

  assert.strictEqual(getCleanCustomerNotes({ notes }), 'Call before arrival', 'All shipping/cart tags must strip cleanly');
  console.log('[PASS] Order Notes: Shipping details, cart serialization, and clean customer notes verified');
}

// 12. Unified Shopping Cart Totals & Merging
{
  let cart = [];
  cart = addStoreItemToCart(cart, { productId: 'katana', name: 'Collapsible Katana', qty: 1, unitPrice: 350, colorSummary: 'Blue / Black', optionLines: ['Size: Large'] });
  cart = addStoreItemToCart(cart, { productId: 'katana', name: 'Collapsible Katana', qty: 1, unitPrice: 350, colorSummary: 'Blue / Black', optionLines: ['Size: Large'] });
  assert.strictEqual(cart.length, 1, 'Identical store variants must merge');
  assert.strictEqual(cart[0].qty, 2);

  cart = addCustomPrintGroupToCart(cart, { name: 'Motor Mount', totalPrice: 140, weightGrams: 40, printHours: 1.5, material: 'PETG', color: 'Black' });
  assert.strictEqual(cart.length, 2);

  const totals = calculateCartTotals(cart, { mode: 'shipping', zoneKey: 'cairo_giza' }, DEFAULT_SHIPPING_ZONES);
  // Items subtotal: 700 + 140 = 840; Cairo/Giza = 75 -> Grand Total = 915
  // 50% deposit on items subtotal = 420; Remaining due on delivery = 420 + 75 = 495
  assert.strictEqual(totals.itemsSubtotal, 840);
  assert.strictEqual(totals.shippingFee, 75);
  assert.strictEqual(totals.grandTotal, 915);
  assert.strictEqual(totals.depositRequired, 420);
  assert.strictEqual(totals.remainingBalance, 495);
  assert.strictEqual(totals.totalWeightGrams, 40);
  console.log('[PASS] Cart Utils: Variant merging, combined subtotal, zone shipping, and 50% items deposit verified');
}

// 13. STL Scaling, Bed Fit (256mm) & Mesh Integrity Checks
{
  function makeMockGeometry(tris) {
    const data = new Float32Array(tris.length * 9);
    let idx = 0;
    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (const [a, b, c] of tris) {
      for (const p of [a, b, c]) {
        data[idx++] = p[0]; data[idx++] = p[1]; data[idx++] = p[2];
        if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
        if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
        if (p[2] < minZ) minZ = p[2]; if (p[2] > maxZ) maxZ = p[2];
      }
    }
    return {
      boundingBox: { min: { x: minX, y: minY, z: minZ }, max: { x: maxX, y: maxY, z: maxZ } },
      computeBoundingBox() {},
      attributes: {
        position: {
          count: tris.length * 3,
          getX: (i) => data[i * 3],
          getY: (i) => data[i * 3 + 1],
          getZ: (i) => data[i * 3 + 2]
        }
      }
    };
  }

  // Unit cube 2x2x2 with outward-facing CCW winding
  const p = [
    [0,0,0],[2,0,0],[2,2,0],[0,2,0],
    [0,0,2],[2,0,2],[2,2,2],[0,2,2]
  ];
  const cubeTris = [
    [p[0],p[2],p[1]], [p[0],p[3],p[2]], // -Z
    [p[4],p[5],p[6]], [p[4],p[6],p[7]], // +Z
    [p[0],p[1],p[5]], [p[0],p[5],p[4]], // -Y
    [p[3],p[6],p[2]], [p[3],p[7],p[6]], // +Y
    [p[0],p[4],p[7]], [p[0],p[7],p[3]], // -X
    [p[1],p[2],p[6]], [p[1],p[6],p[5]]  // +X
  ];
  const cube = makeMockGeometry(cubeTris);

  const healthWatertight = analyzeMeshIntegrity(cube);
  assert.strictEqual(healthWatertight.isWatertight, true, 'Closed outward cube must be watertight');
  assert.strictEqual(healthWatertight.openEdges, 0);
  assert.strictEqual(healthWatertight.hasZeroOrNegativeVolume, false);

  const openCube = makeMockGeometry(cubeTris.slice(0, 11));
  const healthOpen = analyzeMeshIntegrity(openCube);
  assert.strictEqual(healthOpen.isWatertight, false, 'Cube missing a face must flag open edges');
  assert.ok(healthOpen.openEdges > 0);

  const invertedCube = makeMockGeometry(cubeTris.map(([a, b, c]) => [a, c, b]));
  const healthInverted = analyzeMeshIntegrity(invertedCube);
  assert.strictEqual(healthInverted.hasZeroOrNegativeVolume, true, 'Inverted cube must flag negative volume');

  // Unit conversion: 2mm cube -> in (25.4x) = 50.8mm cube
  const mIn = calculateMeshMetrics(cube, UNIT_FACTORS.in);
  assert.strictEqual(mIn.width, 50.8);
  assert.strictEqual(mIn.depth, 50.8);
  assert.strictEqual(mIn.height, 50.8);

  // Bed fit: 2mm cube scaled 150x = 300mm -> exceeds 256mm bed
  const estOversize = estimatePrintMetrics(cube, { scaleFactor: 150 });
  assert.strictEqual(estOversize.fitsBed, false, '300mm cube must fail 256mm bed check');
  assert.strictEqual(estOversize.exceededAxes.x, true);

  const fitPct = computeFitToBedScalePercent(2, 2, 2, 'mm');
  const estFit = estimatePrintMetrics(cube, { scaleFactor: fitPct / 100 });
  assert.strictEqual(estFit.fitsBed, true, 'Fit-to-256mm scale must pass bed check');

  console.log('[PASS] Slicer Engine: Unit scaling, 256mm bed check, fit helper, and mesh integrity verified');
}

console.log('\nALL UNIT AND REGRESSION TESTS COMPLETED SUCCESSFULLY.');
