import "@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getColorHex(colorName = ''): string {
  const c = String(colorName || '').toLowerCase().trim();
  if (c.startsWith('#')) return c;
  if (c.includes('white') || c.includes('marble')) return '#F8FAFC';
  if (c.includes('black') || c.includes('carbon') || c.includes('obsidian')) return '#1E232A';
  if (c.includes('orange') || c.includes('mclaren')) return '#FF8000';
  if (c.includes('silver') || c.includes('grey') || c.includes('gray') || c.includes('titanium')) return '#94A3B8';
  if (c.includes('red') || c.includes('crimson')) return '#EF4444';
  if (c.includes('blue') || c.includes('sky') || c.includes('cobalt')) return '#3B82F6';
  if (c.includes('green') || c.includes('emerald')) return '#10B981';
  if (c.includes('yellow') || c.includes('gold')) return '#EAB308';
  if (c.includes('purple') || c.includes('violet')) return '#8B5CF6';
  if (c.includes('pink')) return '#EC4899';
  if (c.includes('brown') || c.includes('wood')) return '#78350F';
  return '#64748B';
}

interface ParsedOrderMeta {
  parts: Array<{ name: string; quantity: number; weightText: string }>;
  totalPieces: number;
  qualityLabel: string;
  isShipping: boolean;
  fulfillmentLabel: string;
  printerName: string;
  printHoursText: string;
  depositAmount: number | null;
  remainingAmount: number | null;
  cleanNotes: string;
}

function parseOrderMetadata(record: Record<string, unknown>, weightNum: number, totalNum: number | null): ParsedOrderMeta {
  const rawNotes = String(record.notes || '');
  const extractTag = (regex: RegExp) => {
    const m = rawNotes.match(regex);
    return m ? m[1].trim() : '';
  };

  const tier = (extractTag(/\[(?:QUALITY|PROFILE|TIER):([^\]]+)\]/i) || 'standard').toLowerCase();
  const layer = extractTag(/\[LAYER:([^\]]+)\]/i);
  const infill = extractTag(/\[INFILL:([^\]]+)\]/i);
  let qualityLabel = 'Standard';
  if (tier === 'economy') qualityLabel = 'Fast';
  else if (tier === 'professional') qualityLabel = 'Fine';
  else if (tier === 'custom') qualityLabel = `Custom (${layer || '0.20mm'}, ${infill || '20%'})`;
  else if (layer || infill) qualityLabel = `Standard (${layer || '0.20mm'})`;

  const deliveryTag = extractTag(/\[DELIVERY:([^\]]+)\]/i) || extractTag(/\[Mode:\s*([^\]|]+)/i);
  const deliveryRaw = String(deliveryTag || record.delivery_mode || 'pickup').toLowerCase().trim();
  const isShipping = deliveryRaw.includes('ship') || deliveryRaw.includes('deliver');
  const fulfillmentLabel = isShipping ? 'Nationwide Shipping' : 'Pickup';

  const printerName = extractTag(/\[PRINTER:([^\]]+)\]/i);
  const hoursRaw = parseFloat(extractTag(/\[HOURS:([^\]]+)\]/i));
  const printHoursText = !isNaN(hoursRaw) && hoursRaw > 0
    ? (hoursRaw >= 1 ? `${hoursRaw.toFixed(1)}h` : `${Math.max(1, Math.round(hoursRaw * 60))}m`)
    : '';

  const qtyRaw = parseInt(extractTag(/\[QTY:([^\]]+)\]/i), 10);
  const partsRaw = extractTag(/\[PARTS:([^\]]+)\]/i);
  const parts: Array<{ name: string; quantity: number; weightText: string }> = [];

  if (partsRaw) {
    for (const chunk of partsRaw.split('|')) {
      const trimmed = chunk.trim();
      if (!trimmed) continue;
      const m = trimmed.match(/^(.*?)\s+x(\d+)(?:\s+\(([^)]+)\))?$/i);
      if (m) {
        parts.push({
          name: m[1].trim(),
          quantity: parseInt(m[2], 10) || 1,
          weightText: m[3] ? `${m[3].trim()} subtotal` : 'Size verified by workshop'
        });
      } else {
        parts.push({ name: trimmed, quantity: 1, weightText: 'Size verified by workshop' });
      }
    }
  }

  if (parts.length === 0) {
    const qty = !isNaN(qtyRaw) && qtyRaw > 0 ? qtyRaw : 1;
    parts.push({
      name: String(record.ordername || 'Custom 3D Print Part'),
      quantity: qty,
      weightText: weightNum > 0 ? `${weightNum.toFixed(1)} g total` : 'Confirmed on review'
    });
  }

  const totalPieces = !isNaN(qtyRaw) && qtyRaw > 0
    ? qtyRaw
    : parts.reduce((sum, p) => sum + (p.quantity || 1), 0);

  const depositTag = parseFloat(extractTag(/\[DEPOSIT:([^\]]+)\]/i));
  const balanceTag = parseFloat(extractTag(/\[BALANCE:([^\]]+)\]/i));
  const depositAmount = !isNaN(depositTag) && depositTag > 0
    ? depositTag
    : (totalNum !== null && totalNum > 0 ? Math.ceil(totalNum * 0.5) : null);
  const remainingAmount = !isNaN(balanceTag) && balanceTag >= 0 && depositAmount !== null
    ? balanceTag
    : (totalNum !== null && depositAmount !== null ? Math.max(0, totalNum - depositAmount) : null);

  const cleanNotes = rawNotes
    .replace(/\[(?:PARTS|QTY|PROFILE|TIER|QUALITY|LAYER|INFILL|SUPPORTS|MODEL_G|SUPPORT_G|TOTAL_G|DIM|DELIVERY|DEPOSIT|BALANCE|HOURS|REF|PRINTER|PAYMENT):[^\]]*\]/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim();

  return {
    parts,
    totalPieces,
    qualityLabel,
    isShipping,
    fulfillmentLabel,
    printerName,
    printHoursText,
    depositAmount,
    remainingAmount,
    cleanNotes
  };
}

interface StateTheme {
  key: 'queued' | 'approved' | 'printing' | 'completed' | 'cancelled' | 'other';
  badge: string;
  accentColor: string;
  accentLight: string;
  bannerBg: string;
  bannerBorder: string;
  pillTextColor: string;
  subject: string;
  subtitle: string;
  title: string;
  description: string;
  ctaLabel: string;
  stepIndex: number;
  isCancelled: boolean;
}

function getStateTheme(
  type: string,
  rawStatus: string,
  trackCode: string,
  printerName: string,
  isShipping: boolean
): StateTheme {
  const s = (rawStatus || 'queued').toLowerCase().trim();

  if (type === 'TEST') {
    return {
      key: 'queued',
      badge: 'QUEUED (TEST)',
      accentColor: '#FF8000',
      accentLight: '#FFB347',
      bannerBg: '#26180B',
      bannerBorder: '#FF8000',
      pillTextColor: '#FFFFFF',
      subject: `[Diagnostic Test] Order Summary #${trackCode} | Etba3ly`,
      subtitle: 'SYSTEM DIAGNOSTIC VERIFIED',
      title: 'Resend & Review Template Active',
      description: 'This diagnostic email confirms your transactional email pipeline is active and mirrors the exact Review Page design and state notifications sent to customers.',
      ctaLabel: 'Track Live Order',
      stepIndex: 0,
      isCancelled: false
    };
  }

  if (s === 'approved') {
    return {
      key: 'approved',
      badge: 'APPROVED',
      accentColor: '#06B6D4',
      accentLight: '#22D3EE',
      bannerBg: '#0E242B',
      bannerBorder: '#06B6D4',
      pillTextColor: '#041317',
      subject: `Order Approved: #${trackCode} Confirmed for Printing | Etba3ly`,
      subtitle: 'WORKSHOP REVIEW COMPLETE - CONFIRMED',
      title: 'Order Approved for Production',
      description: 'Great news! Our workshop team has reviewed your 3D model, verified the slicing parameters and final quote, and approved your order. It is now locked in for the next available Elegoo Centauri Carbon build slot.',
      ctaLabel: 'Track Approved Order',
      stepIndex: 1,
      isCancelled: false
    };
  }

  if (s === 'printing') {
    const printerSuffix = printerName ? ` (${printerName.toUpperCase()})` : '';
    return {
      key: 'printing',
      badge: 'PRINTING',
      accentColor: '#3B82F6',
      accentLight: '#60A5FA',
      bannerBg: '#101D35',
      bannerBorder: '#3B82F6',
      pillTextColor: '#FFFFFF',
      subject: `Now Printing: Order #${trackCode} | Etba3ly`,
      subtitle: `ACTIVE ON CENTAURI CARBON${printerSuffix}`,
      title: 'Printing In Progress',
      description: 'Your 3D design is currently on the build plate! Bed leveling, extrusion flow, and layer bonding are calibrated for dimensional precision. We will notify you immediately once printing finishes and passes inspection.',
      ctaLabel: 'Watch Live Progress',
      stepIndex: 2,
      isCancelled: false
    };
  }

  if (s === 'done' || s === 'completed' || s === 'delivered') {
    return {
      key: 'completed',
      badge: 'COMPLETED',
      accentColor: '#34C759',
      accentLight: '#4ADE80',
      bannerBg: '#0E261A',
      bannerBorder: '#34C759',
      pillTextColor: '#051A0E',
      subject: isShipping
        ? `Order Completed & Ready to Ship: #${trackCode} | Etba3ly`
        : `Order Completed & Ready for Pickup: #${trackCode} | Etba3ly`,
      subtitle: isShipping
        ? 'INSPECTED & PACKAGED - PREPARING FOR DISPATCH'
        : 'INSPECTED & PACKAGED - READY FOR COLLECTION',
      title: isShipping ? 'Print Completed & Ready to Ship' : 'Print Completed & Ready',
      description: isShipping
        ? 'Your 3D print has completed manufacturing, supports have been removed, and the part passed post-print quality control. Your order is being packaged for nationwide shipping and we will share courier details once dispatched.'
        : 'Your 3D print has completed manufacturing, supports have been removed, and the part passed post-print quality control. Your order is ready for pickup — please bring your tracking code.',
      ctaLabel: isShipping ? 'View Shipping Details' : 'View Pickup Details',
      stepIndex: 3,
      isCancelled: false
    };
  }

  if (s === 'cancelled' || s === 'canceled') {
    return {
      key: 'cancelled',
      badge: 'CANCELLED',
      accentColor: '#EF4444',
      accentLight: '#F87171',
      bannerBg: '#2B1216',
      bannerBorder: '#EF4444',
      pillTextColor: '#FFFFFF',
      subject: `Order Cancelled: #${trackCode} | Etba3ly`,
      subtitle: 'ORDER CLOSED - REMOVED FROM QUEUE',
      title: 'Order Cancelled',
      description: 'This 3D print order has been cancelled and removed from the production queue. No print job is active and no payment is due. If you need to modify your model file or place a revised order, reply to this email or message us on WhatsApp.',
      ctaLabel: 'View Order Record',
      stepIndex: -1,
      isCancelled: true
    };
  }

  if (type === 'INSERT') {
    return {
      key: 'queued',
      badge: 'QUEUED',
      accentColor: '#FF8000',
      accentLight: '#FFB347',
      bannerBg: '#26180B',
      bannerBorder: '#FF8000',
      pillTextColor: '#FFFFFF',
      subject: `Order Confirmed - In Queue #${trackCode} | Etba3ly`,
      subtitle: 'SUBMITTED FOR WORKSHOP REVIEW',
      title: 'Order Received & Queued',
      description: 'Thank you for manufacturing with Etba3ly! We have logged your 3D model and print specifications in our review queue. You will receive an approval email once our team confirms your print slot.',
      ctaLabel: 'Track Live Order',
      stepIndex: 0,
      isCancelled: false
    };
  }

  if (s === 'queued') {
    return {
      key: 'queued',
      badge: 'QUEUED',
      accentColor: '#FF8000',
      accentLight: '#FFB347',
      bannerBg: '#26180B',
      bannerBorder: '#FF8000',
      pillTextColor: '#FFFFFF',
      subject: `Order Status: Queued #${trackCode} | Etba3ly`,
      subtitle: 'IN WORKSHOP REVIEW QUEUE',
      title: 'Order Placed in Queue',
      description: 'Your order is currently in our scheduling queue and awaiting workshop approval for the next available build plate slot.',
      ctaLabel: 'Track Live Order',
      stepIndex: 0,
      isCancelled: false
    };
  }

  const pretty = (s || 'Updated').toUpperCase();
  return {
    key: 'other',
    badge: pretty,
    accentColor: '#FF8000',
    accentLight: '#FFB347',
    bannerBg: '#26180B',
    bannerBorder: '#FF8000',
    pillTextColor: '#FFFFFF',
    subject: `Order Status Update: ${pretty} #${trackCode} | Etba3ly`,
    subtitle: `ORDER #${trackCode} STATUS CHANGE`,
    title: `Order Status: ${pretty}`,
    description: `The manufacturing status for your order has been updated to ${pretty}.`,
    ctaLabel: 'Track Live Order',
    stepIndex: 0,
    isCancelled: false
  };
}

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  // Check request method
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405, headers: corsHeaders });
  }

  try {
    const payload = await req.json();
    console.log("Received notification payload:", payload);

    const type = payload.type || (payload.old_record ? 'UPDATE' : 'INSERT');
    const whatsappApiKey = payload.whatsapp_api_key || Deno.env.get('CALLMEBOT_API_KEY');
    const rawAdminPhone = payload.whatsapp_number || payload.admin_phone || Deno.env.get('CALLMEBOT_PHONE');
    const telegramBotToken = payload.telegram_bot_token || Deno.env.get('TELEGRAM_BOT_TOKEN');
    const telegramChatId = payload.telegram_chat_id || Deno.env.get('TELEGRAM_CHAT_ID');
    const discordWebhookUrl = payload.discord_webhook_url || Deno.env.get('DISCORD_WEBHOOK_URL');

    // Handle dedicated Telegram connectivity test
    if (type === 'TEST_TELEGRAM') {
      if (!telegramBotToken || !telegramChatId) {
        return new Response(JSON.stringify({ 
          error: 'Missing Telegram bot token or chat ID.' 
        }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      const tgRes = await fetch(`https://api.telegram.org/bot${String(telegramBotToken).trim()}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: String(telegramChatId).trim(),
          text: `[Centurai Print OS] Cloud Telegram bot connection verified! Orders will appear here in real time.`
        })
      });
      const tgData = await tgRes.json();
      return new Response(JSON.stringify(tgData), { 
        status: tgRes.ok ? 200 : 400, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      });
    }

    // Handle dedicated Discord connectivity test
    if (type === 'TEST_DISCORD') {
      if (!discordWebhookUrl) {
        return new Response(JSON.stringify({ 
          error: 'Missing Discord webhook URL.' 
        }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      const dcRes = await fetch(String(discordWebhookUrl).trim(), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: `[Centurai Print OS] Cloud Discord webhook connection verified! Orders will appear here in real time.`
        })
      });
      return new Response(JSON.stringify({ success: dcRes.ok }), { 
        status: dcRes.ok ? 200 : 400, 
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      });
    }

    // Handle dedicated WhatsApp connectivity test
    if (type === 'TEST_WHATSAPP') {
      if (!whatsappApiKey || !rawAdminPhone) {
        return new Response(JSON.stringify({ 
          error: 'Missing CallMeBot API key or WhatsApp phone number.' 
        }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      const cleanPhone = String(rawAdminPhone).replace(/\D/g, "");
      const intlPhone = cleanPhone.startsWith("0") ? "2" + cleanPhone : cleanPhone;
      const testMsg = `[Centurai Workshop Test] Automated WhatsApp alert connection verified! Your workshop alerts are connected directly via the cloud backend.`;
      const botUrl = `https://api.callmebot.com/whatsapp.php?phone=${intlPhone}&text=${encodeURIComponent(testMsg)}&apikey=${encodeURIComponent(String(whatsappApiKey).trim())}`;
      const botRes = await fetch(botUrl);
      const botText = await botRes.text();
      return new Response(JSON.stringify({ 
        success: botRes.ok, 
        status: botRes.status,
        body: botText.slice(0, 200) 
      }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    const record = payload.record || payload.order || (type === 'TEST' ? {
      name: payload.name || "Workshop Diagnostic",
      email: payload.email || payload.recipient,
      ordername: "Centurai Calibration Cube (20mm)",
      material: "PLA",
      color: "McLaren Orange",
      weightgrams: 45,
      pricepergram: 3,
      totalprice: 135,
      tracking_code: "JP-TEST99",
      fileurl: "https://www.printables.com/model/12345",
      status: "queued"
    } : null);
    const old_record = payload.old_record;
    const adminEmail = payload.admin_email;

    if (!record) {
      return new Response(JSON.stringify({ error: 'Missing order record in payload' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Automated backend WhatsApp alert via CallMeBot on new orders (100% cloud delivery, ad-blocker immune)
    if (type === 'INSERT' && whatsappApiKey && rawAdminPhone) {
      try {
        const cleanPhone = String(rawAdminPhone).replace(/\D/g, "");
        const intlPhone = cleanPhone.startsWith("0") ? "2" + cleanPhone : cleanPhone;
        const alertMsg = `[Centurai Workshop Alert] New Order Received!\n` +
          `Tracking: ${record.tracking_code || 'N/A'}\n` +
          `Client: ${record.name || 'Customer'}\n` +
          `Phone: ${record.phone || 'N/A'}\n` +
          `Part: ${record.ordername || 'Untitled Part'}\n` +
          `Material: ${record.material || 'PLA'} (${record.color || 'Standard'})\n` +
          `Weight: ${record.weightgrams ? `${record.weightgrams}g` : 'Reviewing'}\n` +
          `Total: ${record.totalprice !== undefined && record.totalprice !== null ? `${Number(record.totalprice).toFixed(2)} EGP` : 'Pending'}\n` +
          (record.fileurl ? `Model / Files: ${record.fileurl}\n` : '');

        const botUrl = `https://api.callmebot.com/whatsapp.php?phone=${intlPhone}&text=${encodeURIComponent(alertMsg)}&apikey=${encodeURIComponent(String(whatsappApiKey).trim())}`;
        console.log(`Dispatching cloud CallMeBot WhatsApp alert to ${intlPhone}...`);
        const botRes = await fetch(botUrl);
        const botText = await botRes.text();
        console.log(`CallMeBot server response status: ${botRes.status}, body: ${botText.slice(0, 100)}`);
      } catch (waErr) {
        console.warn("Could not dispatch server-side CallMeBot WhatsApp notification:", waErr);
      }
    }

    // Automated backend Telegram push alert on new orders
    if (type === 'INSERT' && telegramBotToken && telegramChatId) {
      try {
        const tgText = `[NEW 3D PRINT ORDER]\n\n` +
          `Tracking: ${record.tracking_code || record.id || 'N/A'}\n` +
          `Client: ${record.name || 'Customer'}\n` +
          `Phone: ${record.phone || 'N/A'}\n` +
          `Part: ${record.ordername || 'Untitled Part'}\n` +
          `Material: ${record.material || 'PLA'} (${record.color || 'Standard'})\n` +
          `Weight: ${record.weightgrams ? `${record.weightgrams}g` : 'Reviewing'}\n` +
          `Total: ${record.totalprice !== undefined && record.totalprice !== null ? `${Number(record.totalprice).toFixed(2)} EGP` : 'Pending'}\n` +
          (record.fileurl ? `Model / File Link:\n${record.fileurl}\n\n` : '\n') +
          `Live Tracking:\nhttps://etba3ly.store/#track?id=${encodeURIComponent(record.tracking_code || record.id || '')}`;

        console.log("Dispatching cloud Telegram alert...");
        await fetch(`https://api.telegram.org/bot${String(telegramBotToken).trim()}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: String(telegramChatId).trim(),
            text: tgText
          })
        });
      } catch (tgErr) {
        console.warn("Could not dispatch server-side Telegram alert:", tgErr);
      }
    }

    // Automated backend Discord webhook alert on new orders
    if (type === 'INSERT' && discordWebhookUrl) {
      try {
        console.log("Dispatching cloud Discord webhook alert...");
        const fields = [
          { name: "Customer", value: `${record.name || 'Customer'} (${record.phone || 'N/A'})`, inline: true },
          { name: "Material", value: `${record.material || 'PLA'} - ${record.color || 'Standard'}`, inline: true },
          { name: "Estimated Weight", value: `${record.weightgrams ? `${record.weightgrams}g` : 'Reviewing'}`, inline: true },
          { name: "Total Price", value: `${record.totalprice !== undefined && record.totalprice !== null ? `${Number(record.totalprice).toFixed(2)} EGP` : 'Pending'}`, inline: true },
          { name: "Tracking Code", value: `${record.tracking_code || record.id || 'N/A'}`, inline: true },
          { name: "Track Order", value: `[Open Tracking](https://etba3ly.store/#track?id=${encodeURIComponent(record.tracking_code || record.id || '')})`, inline: true }
        ];
        if (record.fileurl) {
          fields.push({ name: "Model / File Link", value: String(record.fileurl).slice(0, 1000), inline: false });
        }

        await fetch(String(discordWebhookUrl).trim(), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            content: `[NEW 3D PRINT ORDER] Tracking #${record.tracking_code || record.id}`,
            embeds: [{
              title: `Order: ${record.ordername || "Custom 3D Print"}`,
              color: 0xFF8000,
              fields,
              footer: { text: "Centurai Print OS • Etba3ly" },
              timestamp: new Date().toISOString()
            }]
          })
        });
      } catch (dcErr) {
        console.warn("Could not dispatch server-side Discord alert:", dcErr);
      }
    }

    // Determine recipient for email
    const recipient = record.email || payload.email;
    if (!recipient || typeof recipient !== 'string' || !recipient.includes('@')) {
      console.log('Skipping email: No valid recipient email available for order:', record.id);
      return new Response(JSON.stringify({ message: 'WhatsApp notification dispatched; skipped email (no valid recipient)' }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' }
      });
    }

    const siteUrl = "https://etba3ly.store";
    const trackCode = record.tracking_code || (record.id ? String(record.id) : "N/A");
    const trackUrl = `${siteUrl}/#track?id=${encodeURIComponent(trackCode)}`;

    const currentStatus = (record.status || "queued").toLowerCase().trim();

    if (type === 'UPDATE') {
      const oldStatus = old_record?.status ? String(old_record.status).toLowerCase().trim() : null;
      if (oldStatus && oldStatus === currentStatus) {
        return new Response(JSON.stringify({ message: 'Status did not change' }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
    } else if (type !== 'TEST' && type !== 'INSERT') {
      return new Response(JSON.stringify({ message: `Ignored event type: ${type}` }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Get Resend API Key
    const resendApiKey = Deno.env.get('RESEND_API_KEY');
    if (!resendApiKey) {
      console.error('RESEND_API_KEY is not configured');
      return new Response(JSON.stringify({ 
        error: 'RESEND_API_KEY secret is not configured in Supabase. Please add your Resend API Key in Supabase Project Settings -> Edge Functions -> Secrets.' 
      }), { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
    }

    // Price and weight calculations
    const weightNum = parseFloat(record.weightgrams) || 0;
    const weightGrams = weightNum > 0 ? `${weightNum.toFixed(1)} g` : 'Confirmed on review';
    const rateNum = parseFloat(record.pricepergram) || 3.5;
    const pricePerGram = `${rateNum.toFixed(2)} EGP/g`;
    const totalNum = record.totalprice !== undefined && record.totalprice !== null && !isNaN(Number(record.totalprice))
      ? Number(record.totalprice)
      : (weightNum > 0 ? Math.ceil(weightNum * rateNum) : null);
    const totalPrice = totalNum !== null ? `${totalNum.toFixed(2)} EGP` : 'Confirmed After Review';

    const orderDate = record.createdat
      ? new Date(record.createdat).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
      : new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

    const meta = parseOrderMetadata(record, weightNum, totalNum);
    const state = getStateTheme(type, currentStatus, trackCode, meta.printerName, meta.isShipping);
    const subject = state.subject;
    const colorHex = getColorHex(record.color);

    // Model files or link extraction
    const rawFiles = record.fileurl ? String(record.fileurl).split(',').map(s => s.trim()).filter(Boolean) : [];
    const fileEntries = rawFiles.map((url, i) => {
      const isStorage = url.includes('/storage/v1/object/public/stl-files/') || url.match(/\.(stl|zip|rar|3mf|obj)($|\?)/i);
      let label = isStorage ? `3D CAD File ${rawFiles.length > 1 ? `#${i + 1}` : ''}`.trim() : `External Model Link ${rawFiles.length > 1 ? `#${i + 1}` : ''}`.trim();
      let platform = 'CAD File';
      if (!isStorage) {
        if (url.includes('printables.com')) platform = 'Printables';
        else if (url.includes('thingiverse.com')) platform = 'Thingiverse';
        else if (url.includes('makerworld.com')) platform = 'MakerWorld';
        else if (url.includes('drive.google.com')) platform = 'Google Drive';
        else if (url.includes('dropbox.com')) platform = 'Dropbox';
        else if (url.includes('onedrive.live.com') || url.includes('1drv.ms')) platform = 'OneDrive';
        else platform = 'Web Link';
      }
      return { url, isStorage, label, platform };
    });

    const partsRowsHtml = meta.parts.map((part) => `
      <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #1E222E; border: 1px solid #2C3140; border-radius: 10px; margin-bottom: 8px;">
        <tr>
          <td style="padding: 11px 12px;">
            <table width="100%" border="0" cellspacing="0" cellpadding="0">
              <tr>
                <td width="40" style="vertical-align: middle;">
                  <div style="width: 36px; height: 36px; line-height: 36px; text-align: center; background-color: #252A38; border: 1px solid #353B4D; border-radius: 8px; color: #FF8000; font-size: 11px; font-weight: 800; font-family: 'SF Mono', ui-monospace, Menlo, Consolas, monospace;">
                    3D
                  </div>
                </td>
                <td style="padding: 0 10px; vertical-align: middle;">
                  <div style="font-size: 13.5px; font-weight: 700; color: #F0F0F5; line-height: 1.3;">
                    ${escapeHtml(part.name)}
                  </div>
                  <div style="font-size: 12px; color: #AEAEB2; margin-top: 2px;">
                    ${escapeHtml(part.weightText)}
                  </div>
                </td>
                <td width="46" align="right" style="vertical-align: middle;">
                  <span style="display: inline-block; padding: 4px 10px; border-radius: 8px; background-color: #2B303E; border: 1px solid #3C4254; color: #F0F0F5; font-size: 12.5px; font-weight: 800;">
                    &times;${part.quantity}
                  </span>
                </td>
              </tr>
            </table>
          </td>
        </tr>
      </table>
    `).join('');

    const stepperSteps = [
      { label: 'Queued', activeColor: '#FF8000' },
      { label: 'Approved', activeColor: '#06B6D4' },
      { label: 'Printing', activeColor: '#3B82F6' },
      { label: 'Completed', activeColor: '#34C759' }
    ];

    const stepperHtml = state.isCancelled
      ? `
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #261418; border: 1px solid #EF4444; border-radius: 10px;">
          <tr>
            <td style="padding: 12px 16px; text-align: center;">
              <span style="display: inline-block; padding: 3px 10px; border-radius: 6px; background-color: #EF4444; color: #FFFFFF; font-size: 10px; font-weight: 800; letter-spacing: 0.08em; text-transform: uppercase; vertical-align: middle;">
                CANCELLED
              </span>
              <span style="font-size: 12.5px; font-weight: 700; color: #FCA5A5; margin-left: 8px; vertical-align: middle;">
                Production Stopped &bull; Removed From Queue
              </span>
            </td>
          </tr>
        </table>
      `
      : `
        <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #1E222E; border: 1px solid #2C3140; border-radius: 12px;">
          <tr>
            <td style="padding: 14px 10px;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  ${stepperSteps.map((st, idx) => {
                    const isCompleted = state.key === 'completed' || idx < state.stepIndex;
                    const isCurrent = state.key !== 'completed' && idx === state.stepIndex;
                    const circleBg = isCurrent ? state.accentColor : isCompleted ? '#34C759' : '#161922';
                    const circleBorder = isCurrent ? `2px solid ${state.accentLight}` : isCompleted ? '1.5px solid #34C759' : '1.5px solid #3C4254';
                    const circleText = isCurrent ? state.pillTextColor : isCompleted ? '#051A0E' : '#6E6E73';
                    const labelColor = isCurrent ? state.accentLight : isCompleted ? '#F0F0F5' : '#6E6E73';
                    const labelWeight = isCurrent ? '800' : isCompleted ? '700' : '500';
                    const lineColor = idx <= state.stepIndex ? (state.key === 'completed' ? '#34C759' : state.accentColor) : '#2E3446';

                    const connectorCell = idx > 0
                      ? `<td width="6%" align="center" style="vertical-align: top; padding-top: 12px;"><div style="height: 2px; background-color: ${lineColor};"></div></td>`
                      : '';

                    return `${connectorCell}
                      <td width="20%" align="center" style="vertical-align: top;">
                        <div style="width: 24px; height: 24px; line-height: 22px; border-radius: 50%; background-color: ${circleBg}; border: ${circleBorder}; color: ${circleText}; font-size: 11px; font-weight: 800; margin: 0 auto 5px; text-align: center;">
                          ${idx + 1}
                        </div>
                        <div class="stepper-label" style="font-size: 11px; font-weight: ${labelWeight}; color: ${labelColor}; letter-spacing: 0.01em;">
                          ${st.label}
                        </div>
                        ${isCurrent ? `<div style="font-size: 9px; font-weight: 800; color: ${state.accentLight}; text-transform: uppercase; letter-spacing: 0.06em; margin-top: 2px;">CURRENT</div>` : ''}
                      </td>`;
                  }).join('')}
                </tr>
              </table>
            </td>
          </tr>
        </table>
      `;

    const htmlContent = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <title>${escapeHtml(subject)}</title>
  <style type="text/css">
    body, table, td, a { -webkit-text-size-adjust: 100%; -ms-text-size-adjust: 100%; }
    table, td { mso-table-lspace: 0pt; mso-table-rspace: 0pt; }
    img { -ms-interpolation-mode: bicubic; border: 0; outline: none; text-decoration: none; }
    body { margin: 0; padding: 0; width: 100% !important; background-color: #0A0A0F; font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', 'SF Pro Display', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #F0F0F5; }
    a { color: #FF8000; text-decoration: none; }
    @media only screen and (max-width: 620px) {
      .container-table { width: 100% !important; border-radius: 12px !important; }
      .content-padding { padding-left: 16px !important; padding-right: 16px !important; }
      .stack-column { display: block !important; width: 100% !important; max-width: 100% !important; padding-left: 0 !important; padding-right: 0 !important; }
      .stack-spacer { height: 12px !important; display: block !important; width: 100% !important; }
      .stepper-label { font-size: 10px !important; }
    }
  </style>
</head>
<body style="margin: 0; padding: 0; background-color: #0A0A0F; color: #F0F0F5; -webkit-font-smoothing: antialiased;">
  <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #0A0A0F; padding: 28px 12px;">
    <tr>
      <td align="center">
        <!-- Main Review-Style Glass Card -->
        <table class="container-table" width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 640px; width: 100%; background-color: #161922; border: 1px solid #2A2F3D; border-radius: 16px; overflow: hidden; box-shadow: 0 16px 40px rgba(0, 0, 0, 0.45);">

          <!-- Top State Color Bar -->
          <tr>
            <td style="height: 5px; background-color: ${state.accentColor}; line-height: 5px; font-size: 5px;">&nbsp;</td>
          </tr>

          <!-- Header: Brand + Order Meta -->
          <tr>
            <td class="content-padding" style="padding: 20px 24px 16px; background-color: #161922;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <td align="left" style="vertical-align: middle;">
                    <div style="font-size: 19px; font-weight: 900; letter-spacing: -0.02em; color: #F0F0F5;">
                      ETBA3LY<span style="color: #FF8000;">.STORE</span>
                    </div>
                    <div style="font-size: 11px; font-weight: 600; color: #AEAEB2; margin-top: 2px;">
                      Centurai Print OS &middot; Precision 3D Printing
                    </div>
                  </td>
                  <td align="right" style="vertical-align: middle;">
                    <div style="font-size: 12.5px; color: #AEAEB2;">
                      Order <strong style="color: #F0F0F5; font-family: 'SF Mono', ui-monospace, Menlo, Consolas, monospace;">#${escapeHtml(trackCode)}</strong>
                    </div>
                    <div style="font-size: 11.5px; color: #7E828E; margin-top: 2px;">
                      ${escapeHtml(orderDate)}
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- VERY NOTICEABLE STATE HERO BANNER -->
          <tr>
            <td class="content-padding" style="padding: 0 24px 16px; background-color: #161922;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: ${state.bannerBg}; border: 2px solid ${state.bannerBorder}; border-radius: 12px;">
                <tr>
                  <td style="padding: 18px 20px;">
                    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-bottom: 12px;">
                      <tr>
                        <td align="left" style="vertical-align: middle;">
                          <span style="display: inline-block; padding: 6px 14px; border-radius: 8px; background-color: ${state.accentColor}; color: ${state.pillTextColor}; font-size: 12px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.08em;">
                            STATE: ${escapeHtml(state.badge)}
                          </span>
                        </td>
                        <td align="right" style="vertical-align: middle;">
                          <span style="font-size: 11px; font-weight: 700; color: ${state.accentLight}; text-transform: uppercase; letter-spacing: 0.06em;">
                            ${escapeHtml(state.subtitle)}
                          </span>
                        </td>
                      </tr>
                    </table>

                    <div style="font-size: 23px; font-weight: 800; color: #FFFFFF; letter-spacing: -0.02em; line-height: 1.25; margin-bottom: 8px;">
                      ${escapeHtml(state.title)}
                    </div>
                    <div style="font-size: 13.5px; line-height: 1.6; color: #CBD5E1;">
                      ${escapeHtml(state.description)}
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- 4-Stage State Stepper -->
          <tr>
            <td class="content-padding" style="padding: 0 24px 18px; background-color: #161922;">
              ${stepperHtml}
            </td>
          </tr>

          <!-- Parts & Quantities (Review Page Style) -->
          <tr>
            <td class="content-padding" style="padding: 0 24px 16px; background-color: #161922;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-bottom: 10px;">
                <tr>
                  <td align="left" style="vertical-align: bottom;">
                    <div style="font-size: 16px; font-weight: 800; color: #F0F0F5; letter-spacing: -0.01em;">
                      Parts &amp; Quantities
                    </div>
                    <div style="font-size: 12px; color: #AEAEB2; margin-top: 2px;">
                      ${meta.parts.length} item${meta.parts.length > 1 ? 's' : ''}, ${meta.totalPieces} total piece${meta.totalPieces > 1 ? 's' : ''}
                    </div>
                  </td>
                  <td align="right" style="vertical-align: bottom;">
                    <span style="display: inline-block; padding: 4px 10px; border-radius: 8px; background-color: #1E222E; border: 1px solid #2C3140; font-size: 11px; font-weight: 700; color: #AEAEB2; text-transform: uppercase; letter-spacing: 0.04em;">
                      Order Review
                    </span>
                  </td>
                </tr>
              </table>

              ${partsRowsHtml}

              ${fileEntries.length > 0 ? `
                <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #1E222E; border: 1px solid #2C3140; border-radius: 10px; margin-top: 4px;">
                  <tr>
                    <td style="padding: 10px 12px;">
                      <table width="100%" border="0" cellspacing="0" cellpadding="0">
                        <tr>
                          <td align="left" style="font-size: 12.5px; font-weight: 600; color: #AEAEB2; vertical-align: top; padding-right: 10px;" width="110">
                            Model Link
                          </td>
                          <td align="right" style="font-size: 12.5px; font-weight: 600; vertical-align: top;">
                            ${fileEntries.map(f => `
                              <div style="margin-bottom: 2px;">
                                <a href="${escapeHtml(f.url)}" target="_blank" rel="noreferrer" style="color: #FF8000; text-decoration: none; word-break: break-all;">
                                  ${escapeHtml(f.platform)}: ${escapeHtml(f.label)}
                                </a>
                              </div>
                            `).join('')}
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
              ` : ''}
            </td>
          </tr>

          <!-- Two-Column Print Settings & Contact Details (Review Page Style) -->
          <tr>
            <td class="content-padding" style="padding: 0 24px 16px; background-color: #161922;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0">
                <tr>
                  <!-- Left Column: Print Settings -->
                  <td class="stack-column" width="49%" valign="top" style="background-color: #1E222E; border: 1px solid #2C3140; border-radius: 12px; padding: 14px;">
                    <div style="font-size: 13.5px; font-weight: 800; color: #F0F0F5; margin-bottom: 10px;">
                      Print Settings
                    </div>
                    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="font-size: 12.5px;">
                      <tr>
                        <td style="padding: 4px 0; color: #AEAEB2;">Material</td>
                        <td align="right" style="padding: 4px 0; font-weight: 700; color: #F0F0F5;">${escapeHtml(record.material || 'PLA')}</td>
                      </tr>
                      <tr>
                        <td style="padding: 4px 0; color: #AEAEB2;">Color</td>
                        <td align="right" style="padding: 4px 0; font-weight: 700; color: #F0F0F5;">
                          <span style="display: inline-block; width: 10px; height: 10px; border-radius: 50%; background-color: ${colorHex}; border: 1px solid rgba(255,255,255,0.4); vertical-align: middle; margin-right: 5px;"></span>
                          <span style="vertical-align: middle;">${escapeHtml(record.color || 'Standard')}</span>
                        </td>
                      </tr>
                      <tr>
                        <td style="padding: 4px 0; color: #AEAEB2;">Quality</td>
                        <td align="right" style="padding: 4px 0; font-weight: 700; color: #F0F0F5;">${escapeHtml(meta.qualityLabel)}</td>
                      </tr>
                      <tr>
                        <td style="padding: 4px 0; color: #AEAEB2;">Fulfillment</td>
                        <td align="right" style="padding: 4px 0; font-weight: 700; color: #F0F0F5;">${escapeHtml(meta.fulfillmentLabel)}</td>
                      </tr>
                    </table>
                  </td>

                  <td class="stack-spacer" width="2%" style="font-size: 0; line-height: 0;">&nbsp;</td>

                  <!-- Right Column: Contact Details -->
                  <td class="stack-column" width="49%" valign="top" style="background-color: #1E222E; border: 1px solid #2C3140; border-radius: 12px; padding: 14px;">
                    <div style="font-size: 13.5px; font-weight: 800; color: #F0F0F5; margin-bottom: 10px;">
                      Contact Details
                    </div>
                    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="font-size: 12.5px;">
                      <tr>
                        <td style="padding: 4px 0; color: #AEAEB2;">Name</td>
                        <td align="right" style="padding: 4px 0; font-weight: 700; color: #F0F0F5;">${escapeHtml(record.name || 'Valued Client')}</td>
                      </tr>
                      <tr>
                        <td style="padding: 4px 0; color: #AEAEB2;">Phone</td>
                        <td align="right" style="padding: 4px 0; font-weight: 700; color: #F0F0F5;">${escapeHtml(record.phone || 'On file')}</td>
                      </tr>
                      <tr>
                        <td style="padding: 4px 0; color: #AEAEB2;">Email</td>
                        <td align="right" style="padding: 4px 0; font-weight: 700; color: #F0F0F5; word-break: break-all;">${escapeHtml(recipient)}</td>
                      </tr>
                      ${meta.cleanNotes ? `
                      <tr>
                        <td style="padding: 4px 0; color: #AEAEB2; vertical-align: top;">Notes</td>
                        <td align="right" style="padding: 4px 0; font-weight: 700; color: #F0F0F5;">${escapeHtml(meta.cleanNotes.slice(0, 90))}</td>
                      </tr>
                      ` : ''}
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Invoice Summary Box (Review Page Style) -->
          <tr>
            <td class="content-padding" style="padding: 0 24px 18px; background-color: #161922;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #1E222E; border: 1px solid #353B4D; border-radius: 12px;">
                <tr>
                  <td style="padding: 16px;">
                    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="font-size: 13px;">
                      <tr>
                        <td style="padding: 4px 0; color: #AEAEB2;">Combined Weight</td>
                        <td align="right" style="padding: 4px 0; font-weight: 700; color: #F0F0F5;">${escapeHtml(weightGrams)}</td>
                      </tr>
                      ${meta.printHoursText ? `
                      <tr>
                        <td style="padding: 4px 0; color: #AEAEB2;">Estimated Print Time</td>
                        <td align="right" style="padding: 4px 0; font-weight: 700; color: #F0F0F5;">${escapeHtml(meta.printHoursText)}</td>
                      </tr>
                      ` : ''}
                      <tr>
                        <td style="padding: 4px 0; color: #AEAEB2;">Pricing Rate</td>
                        <td align="right" style="padding: 4px 0; font-weight: 700; color: #F0F0F5;">${escapeHtml(pricePerGram)}</td>
                      </tr>
                      <tr>
                        <td style="padding: 4px 0 10px; color: #AEAEB2;">Slicing Fee</td>
                        <td align="right" style="padding: 4px 0 10px; font-weight: 700; color: #34C759;">Waived</td>
                      </tr>
                      <tr>
                        <td colspan="2" style="border-top: 1px solid #2C3140; padding-top: 12px;">
                          <table width="100%" border="0" cellspacing="0" cellpadding="0">
                            <tr>
                              <td style="font-size: 16px; font-weight: 800; color: #F0F0F5;">
                                ${state.isCancelled ? 'Order Total' : state.key === 'queued' ? 'Estimated Total' : 'Confirmed Total'}
                              </td>
                              <td align="right" style="font-size: 20px; font-weight: 900; color: ${state.isCancelled ? '#F87171' : '#FF8000'};">
                                ${state.isCancelled ? 'CANCELLED (0.00 EGP)' : escapeHtml(totalPrice)}
                              </td>
                            </tr>
                          </table>
                        </td>
                      </tr>
                    </table>

                    ${!state.isCancelled && meta.depositAmount !== null && meta.remainingAmount !== null ? `
                    <table width="100%" border="0" cellspacing="0" cellpadding="0" style="margin-top: 10px; background-color: #161922; border: 1px solid #2C3140; border-radius: 8px;">
                      <tr>
                        <td style="padding: 9px 12px; font-size: 12.5px; color: #AEAEB2;">
                          50% Deposit: <strong style="color: #34C759;">${meta.depositAmount} EGP</strong>
                        </td>
                        <td align="right" style="padding: 9px 12px; font-size: 12.5px; color: #AEAEB2;">
                          ${meta.isShipping ? 'Upon Delivery:' : 'Upon Pickup:'} <strong style="color: #F0F0F5;">${meta.remainingAmount} EGP</strong>
                        </td>
                      </tr>
                    </table>
                    ` : ''}

                    <div style="font-size: 11.5px; color: #7E828E; margin-top: 10px; line-height: 1.5;">
                      Calibrated for our 256 &times; 256 &times; 256 mm build plate. Etba3ly 3D Printing Workshop.
                    </div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Tracking Box & CTA (Review / Confirmation Style) -->
          <tr>
            <td class="content-padding" style="padding: 4px 24px 24px; background-color: #161922; text-align: center;">
              <table width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 340px; margin: 0 auto 16px; background-color: rgba(255, 128, 0, 0.08); border: 1.5px dashed rgba(255, 128, 0, 0.45); border-radius: 12px;">
                <tr>
                  <td style="padding: 12px 16px; text-align: center;">
                    <div style="font-size: 10px; font-weight: 700; color: #AEAEB2; text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 4px;">
                      Tracking Code
                    </div>
                    <div style="font-size: 24px; font-weight: 900; font-family: 'SF Mono', ui-monospace, Menlo, Monaco, Consolas, monospace; color: #FF8000; letter-spacing: 0.1em;">
                      ${escapeHtml(trackCode)}
                    </div>
                  </td>
                </tr>
              </table>

              <div>
                <a href="${escapeHtml(trackUrl)}" target="_blank" rel="noreferrer" style="display: inline-block; background-color: #FF8000; color: #FFFFFF; text-decoration: none; padding: 13px 32px; border-radius: 8px; font-size: 14px; font-weight: 700; letter-spacing: 0.02em;">
                  ${escapeHtml(state.ctaLabel)}
                </a>
              </div>
              <div style="font-size: 12px; color: #7E828E; margin-top: 12px;">
                Use your tracking code anytime to inspect live progress and ${meta.isShipping ? 'shipping' : 'fulfillment'} notices.
              </div>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td class="content-padding" style="background-color: #12151D; border-top: 1px solid #2A2F3D; padding: 18px 24px; text-align: center;">
              <div style="margin-bottom: 8px;">
                <a href="https://wa.me/201026027552" target="_blank" rel="noreferrer" style="font-size: 12px; font-weight: 600; color: #FF8000; text-decoration: none;">WhatsApp Support</a>
                <span style="color: #3C4254; margin: 0 8px;">|</span>
                <a href="mailto:support@etba3ly.store" style="font-size: 12px; font-weight: 600; color: #FF8000; text-decoration: none;">Email Support</a>
              </div>
              <div style="font-size: 11.5px; color: #AEAEB2; margin-bottom: 3px;">
                Etba3ly 3D Printing | Powered by Centurai Print OS
              </div>
              <div style="font-size: 11px; color: #7E828E;">
                Automated status notification sent to ${escapeHtml(recipient)}
              </div>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`.trim();

    // Plain text alternative for anti-spam deliverability
    const textContent = `
ETBA3LY - 3D PRINTING (CENTURAI PRINT OS)
========================================
STATE: ${state.badge}
${state.title.toUpperCase()}
${state.subtitle}

Hello ${record.name || 'Customer'},

${state.description}

----------------------------------------
PARTS & QUANTITIES
----------------------------------------
${meta.parts.map(p => `- ${p.name} (x${p.quantity}) — ${p.weightText}`).join('\n')}

----------------------------------------
PRINT SETTINGS & CONTACT DETAILS
----------------------------------------
Order Code:       #${trackCode}
Date:             ${orderDate}
State:            ${state.badge}
Material:         ${record.material || 'PLA'}
Color:            ${record.color || 'Standard'}
Quality:          ${meta.qualityLabel}
Fulfillment:      ${meta.fulfillmentLabel}
Client:           ${record.name || 'Valued Client'}
Phone:            ${record.phone || 'On file'}
Email:            ${recipient}
${meta.cleanNotes ? `Notes:            ${meta.cleanNotes}\n` : ''}
----------------------------------------
INVOICE SUMMARY
----------------------------------------
Combined Weight:  ${weightGrams}
Pricing Rate:     ${pricePerGram}
Slicing Fee:      Waived
TOTAL:            ${state.isCancelled ? 'CANCELLED (0.00 EGP)' : totalPrice}
${!state.isCancelled && meta.depositAmount !== null ? `50% Deposit:      ${meta.depositAmount} EGP\n${meta.isShipping ? 'Upon Delivery:' : 'Upon Pickup:'}    ${meta.remainingAmount} EGP\n` : ''}----------------------------------------

Track your order:
${trackUrl}

Need help?
WhatsApp: https://wa.me/201026027552
Email: support@etba3ly.store
Web: ${siteUrl}

Etba3ly 3D Printing | Powered by Centurai Print OS
Automated notification sent to ${recipient}
`.trim();

    // Send email using Resend API
    const senderEmail = Deno.env.get('SENDER_EMAIL') || 'Etba3ly <orders@etba3ly.store>';
    const replyToEmail = Deno.env.get('REPLY_TO_EMAIL') || 'support@etba3ly.store';

    console.log(`Sending email via Resend to ${recipient}...`);
    let resendResponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${resendApiKey}`
      },
      body: JSON.stringify({
        from: senderEmail,
        reply_to: replyToEmail,
        to: [recipient],
        subject: subject,
        html: htmlContent,
        text: textContent
      })
    });

    let resendData = await resendResponse.json();

    // If custom domain is pending SES propagation (403), gracefully fallback to onboarding@resend.dev
    if (!resendResponse.ok && resendData?.message && resendData.message.includes('not verified')) {
      console.warn('Domain not yet fully active on Resend, attempting temporary fallback to onboarding@resend.dev...');
      resendResponse = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${resendApiKey}`
        },
        body: JSON.stringify({
          from: 'Etba3ly <onboarding@resend.dev>',
          reply_to: replyToEmail,
          to: [recipient],
          subject: subject,
          html: htmlContent,
          text: textContent
        })
      });
      resendData = await resendResponse.json();
    }

    if (!resendResponse.ok) {
      console.error('Resend API returned error:', resendData);
      return new Response(JSON.stringify({ error: resendData }), { 
        status: resendResponse.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' } 
      });
    }

    // Send admin notification copy for new orders
    if (type === 'INSERT' && adminEmail && typeof adminEmail === 'string' && adminEmail.includes('@') && adminEmail !== recipient) {
      try {
        console.log(`Sending new order alert copy to admin: ${adminEmail}`);
        await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${resendApiKey}`
          },
          body: JSON.stringify({
            from: senderEmail,
            reply_to: recipient,
            to: [adminEmail],
            subject: `[NEW ORDER ALERT] Invoice #${trackCode} from ${record.name || 'Customer'}`,
            html: htmlContent,
            text: textContent
          })
        });
      } catch (adminErr) {
        console.warn('Could not dispatch admin copy:', adminErr);
      }
    }

    console.log('Email sent successfully:', resendData);
    return new Response(JSON.stringify({ success: true, id: resendData.id }), {
      status: 200,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });

  } catch (err) {
    console.error('Error processing notification:', err);
    return new Response(JSON.stringify({ error: err.message }), { 
      status: 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' }
    });
  }
});