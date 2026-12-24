// src/utils/storeImageOptimizer.js
// Fast client-side image resizing/WebP compression and parallel Supabase Storage uploader
// for the Ready-Made Store Admin. Zero emojis.

export function formatFileSize(bytes) {
  const num = Number(bytes) || 0;
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${Math.round(num / 1024)} KB`;
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}

function getBaseName(filename = 'photo') {
  const cleaned = String(filename || 'photo')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 48);
  return cleaned || 'photo';
}

function loadBitmapOrImage(file) {
  if (typeof createImageBitmap === 'function') {
    return createImageBitmap(file, { imageOrientation: 'from-image' })
      .then((bmp) => ({ source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() }))
      .catch(() => loadHtmlImage(file));
  }
  return loadHtmlImage(file);
}

function loadHtmlImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        close: () => URL.revokeObjectURL(url),
      });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode image file.'));
    };
    img.src = url;
  });
}

function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Resizes and compresses a product photo to WebP (JPEG fallback) in the browser
 * so uploads are fast and storefront pages load quickly.
 * Keeps animated GIFs untouched.
 */
export async function optimizeStoreImage(
  file,
  { maxDimension = 1080, quality = 0.80 } = {}
) {
  if (!file || typeof file.type !== 'string' || !file.type.startsWith('image/')) {
    throw new Error(`"${file?.name || 'File'}" is not a supported image.`);
  }

  if (file.type === 'image/gif' || file.type === 'image/svg+xml') {
    return {
      file,
      originalSize: file.size,
      optimizedSize: file.size,
      width: 0,
      height: 0,
    };
  }

  const decoded = await loadBitmapOrImage(file);
  try {
    const origW = decoded.width || 1;
    const origH = decoded.height || 1;
    const scale = Math.min(1, maxDimension / Math.max(origW, origH));
    const width = Math.max(1, Math.round(origW * scale));
    const height = Math.max(1, Math.round(origH * scale));

    const alreadyCompact =
      scale === 1 &&
      file.size <= 220 * 1024 &&
      (file.type === 'image/webp' || file.type === 'image/jpeg');

    if (alreadyCompact) {
      return {
        file,
        originalSize: file.size,
        optimizedSize: file.size,
        width,
        height,
      };
    }

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) {
      return { file, originalSize: file.size, optimizedSize: file.size, width, height };
    }
    ctx.drawImage(decoded.source, 0, 0, width, height);

    let outType = 'image/webp';
    let blob = await canvasToBlob(canvas, 'image/webp', quality);
    if (!blob || blob.type !== 'image/webp') {
      outType = 'image/jpeg';
      blob = await canvasToBlob(canvas, 'image/jpeg', quality);
    }

    if (!blob || (scale === 1 && blob.size >= file.size && (file.type === 'image/webp' || file.type === 'image/jpeg'))) {
      return {
        file,
        originalSize: file.size,
        optimizedSize: file.size,
        width,
        height,
      };
    }

    const ext = outType === 'image/webp' ? 'webp' : 'jpg';
    const optimizedFile = new File([blob], `${getBaseName(file.name)}.${ext}`, {
      type: outType,
      lastModified: Date.now(),
    });

    return {
      file: optimizedFile,
      originalSize: file.size,
      optimizedSize: optimizedFile.size,
      width,
      height,
    };
  } finally {
    decoded.close?.();
  }
}

function getExtensionForFile(file) {
  const mime = String(file?.type || '').toLowerCase();
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'jpg';
  if (mime === 'image/png') return 'png';
  if (mime === 'image/gif') return 'gif';
  if (mime === 'image/svg+xml') return 'svg';
  const match = String(file?.name || '').match(/\.([a-zA-Z0-9]+)$/);
  return match ? match[1].toLowerCase() : 'webp';
}

/**
 * Optimizes and uploads multiple image entries in parallel (concurrency = 3)
 * to Supabase Storage bucket `gallery-media` under `store/`.
 */
export async function uploadStoreImagesToSupabase(
  supabase,
  entries,
  { concurrency = 5, onItemUpdate = () => {} } = {}
) {
  if (!supabase) {
    entries.forEach((entry) => {
      onItemUpdate(entry.id, { status: 'error', error: 'Database storage unavailable.' });
    });
    return [];
  }

  const results = [];
  let cursor = 0;

  async function processOne(entry) {
    const { id, file } = entry;
    try {
      onItemUpdate(id, { status: 'optimizing', error: null });
      const opt = await optimizeStoreImage(file);
      onItemUpdate(id, {
        status: 'uploading',
        originalSize: opt.originalSize,
        optimizedSize: opt.optimizedSize,
        width: opt.width,
        height: opt.height,
      });

      const ext = getExtensionForFile(opt.file);
      const rand = Math.random().toString(36).slice(2, 7);
      const path = `store/${Date.now()}-${rand}-${getBaseName(file.name)}.${ext}`;

      const { error: uploadErr } = await supabase.storage
        .from('gallery-media')
        .upload(path, opt.file, {
          contentType: opt.file.type || 'image/webp',
          cacheControl: '31536000',
          upsert: false,
        });

      if (uploadErr) {
        throw uploadErr;
      }

      const { data: pub } = supabase.storage.from('gallery-media').getPublicUrl(path);
      const url = pub?.publicUrl || '';
      if (!url) {
        throw new Error('Upload succeeded but public URL could not be generated.');
      }

      onItemUpdate(id, {
        status: 'done',
        url,
        storagePath: path,
        originalSize: opt.originalSize,
        optimizedSize: opt.optimizedSize,
        error: null,
      });
      results.push({ id, ok: true, url, storagePath: path });
    } catch (err) {
      const msg = err?.message || 'Upload failed.';
      onItemUpdate(id, { status: 'error', error: msg });
      results.push({ id, ok: false, error: msg });
    }
  }

  async function worker() {
    while (cursor < entries.length) {
      const next = entries[cursor++];
      await processOne(next);
    }
  }

  const poolSize = Math.max(1, Math.min(concurrency, entries.length));
  await Promise.all(Array.from({ length: poolSize }, () => worker()));
  return results;
}
