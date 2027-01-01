// src/utils/orderAdminNotes.js
// Admin-only order notes & high-clarity 1920px WebP photo notes persistence,
// private bucket upload, signed URL caching, and storage cleanup on delete. Zero emojis.

import { optimizeStoreImage } from './storeImageOptimizer';
import { isMissingTableError } from './siteConfigPersistence';

export const ORDER_NOTES_BUCKET = 'order-notes';
const FALLBACK_PUBLIC_BUCKET = 'gallery-media';
const SIGNED_URL_TTL_SECONDS = 3600;
const SIGNED_URL_CACHE_MS = 50 * 60 * 1000;
const LOCAL_FALLBACK_KEY_PREFIX = 'etba3ly_admin_order_note_';

// In-memory cache: `${bucket}:${storagePath}` -> { url, expiresAt }
const signedUrlCache = new Map();

let adminNotesTableAvailable = true;

function sanitizeSegment(str = 'photo') {
  return (
    String(str || 'photo')
      .replace(/\.[^.]+$/, '')
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 48) || 'photo'
  );
}

function getExtension(file) {
  const mime = String(file?.type || '').toLowerCase();
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/jpeg' || mime === 'image/jpg') return 'jpg';
  if (mime === 'image/png') return 'png';
  if (mime === 'image/gif') return 'gif';
  const m = String(file?.name || '').match(/\.([a-zA-Z0-9]+)$/);
  return m ? m[1].toLowerCase() : 'webp';
}

function stripEphemeralPhotoFields(photos = []) {
  if (!Array.isArray(photos)) return [];
  return photos
    .filter((p) => p && typeof p === 'object' && p.storagePath)
    .map((p) => ({
      id: String(p.id || `ph_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`),
      bucket: String(p.bucket || ORDER_NOTES_BUCKET),
      storagePath: String(p.storagePath),
      publicUrl: p.publicUrl ? String(p.publicUrl) : '',
      fileName: String(p.fileName || 'Slicer_Note.webp'),
      caption: String(p.caption || ''),
      width: Number(p.width) || 0,
      height: Number(p.height) || 0,
      sizeBytes: Number(p.sizeBytes) || 0,
      createdAt: p.createdAt || new Date().toISOString(),
    }));
}

function readLocalFallback(orderId) {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(`${LOCAL_FALLBACK_KEY_PREFIX}${orderId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return {
      noteText: String(parsed?.noteText || ''),
      photos: stripEphemeralPhotoFields(parsed?.photos || []),
      updatedAt: parsed?.updatedAt || null,
    };
  } catch {
    return null;
  }
}

function writeLocalFallback(orderId, record) {
  try {
    if (typeof localStorage === 'undefined') return;
    const key = `${LOCAL_FALLBACK_KEY_PREFIX}${orderId}`;
    const hasContent = Boolean(String(record?.noteText || '').trim()) || (record?.photos?.length > 0);
    if (!hasContent) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(
        key,
        JSON.stringify({
          noteText: String(record?.noteText || ''),
          photos: stripEphemeralPhotoFields(record?.photos || []),
          updatedAt: record?.updatedAt || new Date().toISOString(),
        })
      );
    }
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Resolve signed viewing URLs for private `order-notes` bucket photos with in-memory caching.
 */
export async function resolveOrderNotePhotoUrls(supabase, photos = []) {
  const normalized = stripEphemeralPhotoFields(photos);
  if (normalized.length === 0) return [];
  if (!supabase) {
    return normalized.map((p) => ({ ...p, viewUrl: p.publicUrl || '' }));
  }

  const now = Date.now();
  const pathsToSignByBucket = new Map();

  for (const photo of normalized) {
    if (photo.bucket !== ORDER_NOTES_BUCKET && photo.publicUrl) {
      continue;
    }
    const cacheKey = `${photo.bucket}:${photo.storagePath}`;
    const cached = signedUrlCache.get(cacheKey);
    if (cached && cached.expiresAt > now && cached.url) {
      continue;
    }
    const list = pathsToSignByBucket.get(photo.bucket) || [];
    list.push(photo.storagePath);
    pathsToSignByBucket.set(photo.bucket, list);
  }

  for (const [bucket, paths] of pathsToSignByBucket.entries()) {
    const uniquePaths = [...new Set(paths)];
    if (uniquePaths.length === 0) continue;
    try {
      const { data, error } = await supabase.storage
        .from(bucket)
        .createSignedUrls(uniquePaths, SIGNED_URL_TTL_SECONDS);
      if (!error && Array.isArray(data)) {
        for (const item of data) {
          if (item?.path && item?.signedUrl) {
            signedUrlCache.set(`${bucket}:${item.path}`, {
              url: item.signedUrl,
              expiresAt: Date.now() + SIGNED_URL_CACHE_MS,
            });
          }
        }
      }
    } catch {
      // Ignore signing errors; fallback handled per photo below
    }
  }

  return normalized.map((photo) => {
    const cacheKey = `${photo.bucket}:${photo.storagePath}`;
    const cached = signedUrlCache.get(cacheKey);
    return {
      ...photo,
      viewUrl: cached?.url || photo.publicUrl || '',
    };
  });
}

/**
 * Fetch admin-only text note and resolved photo list for a given order ID.
 */
export async function fetchOrderAdminNote(supabase, orderId) {
  const cleanId = String(orderId || '').trim();
  if (!cleanId) {
    return { noteText: '', photos: [], updatedAt: null };
  }

  if (supabase && adminNotesTableAvailable) {
    const { data, error, status } = await supabase
      .from('order_admin_notes')
      .select('order_id, note_text, photos, updated_at')
      .eq('order_id', cleanId)
      .maybeSingle();

    if (error) {
      if (isMissingTableError(error, status)) {
        adminNotesTableAvailable = false;
      } else {
        throw error;
      }
    } else if (data) {
      const hydratedPhotos = await resolveOrderNotePhotoUrls(supabase, data.photos || []);
      return {
        noteText: String(data.note_text || ''),
        photos: hydratedPhotos,
        updatedAt: data.updated_at || null,
      };
    } else {
      return { noteText: '', photos: [], updatedAt: null };
    }
  }

  const local = readLocalFallback(cleanId);
  if (!local) {
    return { noteText: '', photos: [], updatedAt: null };
  }
  const hydratedPhotos = await resolveOrderNotePhotoUrls(supabase, local.photos || []);
  return {
    noteText: local.noteText,
    photos: hydratedPhotos,
    updatedAt: local.updatedAt,
  };
}

/**
 * Persist admin text note and photo metadata array for an order.
 * Deletes the database row cleanly when both noteText and photos are empty.
 */
export async function saveOrderAdminNoteRecord(supabase, orderId, { noteText = '', photos = [] } = {}) {
  const cleanId = String(orderId || '').trim();
  if (!cleanId) return { noteText: '', photos: [], updatedAt: null };

  const cleanText = String(noteText || '');
  const storedPhotos = stripEphemeralPhotoFields(photos);
  const updatedAt = new Date().toISOString();
  const isEmpty = !cleanText.trim() && storedPhotos.length === 0;

  if (supabase && adminNotesTableAvailable) {
    if (isEmpty) {
      const { error, status } = await supabase
        .from('order_admin_notes')
        .delete()
        .eq('order_id', cleanId);
      if (error && isMissingTableError(error, status)) {
        adminNotesTableAvailable = false;
      } else if (error) {
        throw error;
      }
    } else {
      const { error, status } = await supabase
        .from('order_admin_notes')
        .upsert(
          {
            order_id: cleanId,
            note_text: cleanText,
            photos: storedPhotos,
            updated_at: updatedAt,
          },
          { onConflict: 'order_id' }
        );
      if (error && isMissingTableError(error, status)) {
        adminNotesTableAvailable = false;
      } else if (error) {
        throw error;
      }
    }
  }

  if (!adminNotesTableAvailable) {
    writeLocalFallback(cleanId, { noteText: cleanText, photos: storedPhotos, updatedAt });
  }

  const hydratedPhotos = await resolveOrderNotePhotoUrls(supabase, storedPhotos);
  return {
    noteText: cleanText,
    photos: hydratedPhotos,
    updatedAt: isEmpty ? null : updatedAt,
  };
}

/**
 * Optimize (1920px WebP @ 0.85 quality for crisp slicer text readability) and upload
 * one or more image files to the private `order-notes` bucket.
 */
export async function uploadOrderNotePhotos(
  supabase,
  orderId,
  files,
  { onProgress = () => {} } = {}
) {
  const cleanId = sanitizeSegment(String(orderId || 'order'));
  const rawList = Array.from(files || []).filter(
    (f) => f && typeof f.type === 'string' && f.type.startsWith('image/')
  );
  if (!supabase) {
    throw new Error('Database storage client is unavailable.');
  }
  if (rawList.length === 0) {
    return [];
  }

  const uploaded = [];

  for (let i = 0; i < rawList.length; i++) {
    const rawFile = rawList[i];
    const fallbackBase =
      !rawFile.name || rawFile.name === 'image.png' || rawFile.name === 'blob'
        ? `Sliced_Plate_${new Date().toISOString().slice(0, 10)}`
        : rawFile.name;

    const queueId = `up_${Date.now()}_${i}`;
    onProgress({
      queueId,
      index: i,
      total: rawList.length,
      fileName: fallbackBase,
      stage: 'optimizing',
    });

    const opt = await optimizeStoreImage(rawFile, {
      maxDimension: 1920,
      quality: 0.85,
    });

    onProgress({
      queueId,
      index: i,
      total: rawList.length,
      fileName: fallbackBase,
      stage: 'uploading',
      optimizedSize: opt.optimizedSize,
    });

    const ext = getExtension(opt.file);
    const rand = Math.random().toString(36).slice(2, 8);
    const baseName = sanitizeSegment(fallbackBase);
    let targetBucket = ORDER_NOTES_BUCKET;
    let storagePath = `orders/${cleanId}/${Date.now()}-${rand}-${baseName}.${ext}`;
    let publicUrl = '';

    let { error: uploadErr } = await supabase.storage
      .from(targetBucket)
      .upload(storagePath, opt.file, {
        contentType: opt.file.type || 'image/webp',
        cacheControl: '31536000',
        upsert: false,
      });

    if (uploadErr && /bucket not found|does not exist/i.test(uploadErr.message || '')) {
      targetBucket = FALLBACK_PUBLIC_BUCKET;
      storagePath = `order-notes-fallback/${cleanId}/${Date.now()}-${rand}-${baseName}.${ext}`;
      ({ error: uploadErr } = await supabase.storage
        .from(targetBucket)
        .upload(storagePath, opt.file, {
          contentType: opt.file.type || 'image/webp',
          cacheControl: '31536000',
          upsert: false,
        }));
      if (!uploadErr) {
        const { data: pub } = supabase.storage.from(targetBucket).getPublicUrl(storagePath);
        publicUrl = pub?.publicUrl || '';
      }
    }

    if (uploadErr) {
      throw uploadErr;
    }

    const photoMeta = {
      id: `ph_${Date.now()}_${rand}`,
      bucket: targetBucket,
      storagePath,
      publicUrl,
      fileName: `${baseName}.${ext}`,
      caption: '',
      width: opt.width || 0,
      height: opt.height || 0,
      sizeBytes: opt.optimizedSize || opt.file.size || 0,
      createdAt: new Date().toISOString(),
    };

    uploaded.push(photoMeta);
    onProgress({
      queueId,
      index: i,
      total: rawList.length,
      fileName: fallbackBase,
      stage: 'done',
      optimizedSize: opt.optimizedSize,
    });
  }

  return resolveOrderNotePhotoUrls(supabase, uploaded);
}

/**
 * Remove a single photo from Supabase Storage and update the order's admin note record.
 */
export async function removeOrderNotePhoto(supabase, orderId, currentRecord, photoId) {
  const photos = Array.isArray(currentRecord?.photos) ? currentRecord.photos : [];
  const target = photos.find((p) => p.id === photoId);
  const remaining = photos.filter((p) => p.id !== photoId);

  if (supabase && target?.storagePath) {
    const bucket = target.bucket || ORDER_NOTES_BUCKET;
    signedUrlCache.delete(`${bucket}:${target.storagePath}`);
    try {
      await supabase.storage.from(bucket).remove([target.storagePath]);
    } catch (err) {
      console.error('Failed to remove note photo from storage:', err);
    }
  }

  return saveOrderAdminNoteRecord(supabase, orderId, {
    noteText: currentRecord?.noteText || '',
    photos: remaining,
  });
}

/**
 * Automatically delete all attached admin note photos from Supabase Storage
 * and delete `order_admin_notes` rows when one or more orders are permanently deleted.
 */
export async function cleanupOrderAdminNotesForOrders(supabase, orderIds) {
  const ids = (Array.isArray(orderIds) ? orderIds : [orderIds])
    .map((id) => String(id ?? '').trim())
    .filter(Boolean);
  if (ids.length === 0) return;

  const pathsByBucket = new Map();

  if (supabase && adminNotesTableAvailable) {
    try {
      const { data, error, status } = await supabase
        .from('order_admin_notes')
        .select('order_id, photos')
        .in('order_id', ids);

      if (error && isMissingTableError(error, status)) {
        adminNotesTableAvailable = false;
      } else if (Array.isArray(data)) {
        for (const row of data) {
          const rowPhotos = Array.isArray(row?.photos) ? row.photos : [];
          for (const p of rowPhotos) {
            if (!p?.storagePath) continue;
            const bucket = p.bucket || ORDER_NOTES_BUCKET;
            signedUrlCache.delete(`${bucket}:${p.storagePath}`);
            const list = pathsByBucket.get(bucket) || [];
            list.push(p.storagePath);
            pathsByBucket.set(bucket, list);
          }
        }
      }
    } catch (err) {
      console.error('Error reading order_admin_notes before order cleanup:', err);
    }
  }

  for (const id of ids) {
    const local = readLocalFallback(id);
    if (local?.photos?.length) {
      for (const p of local.photos) {
        if (!p?.storagePath) continue;
        const bucket = p.bucket || ORDER_NOTES_BUCKET;
        signedUrlCache.delete(`${bucket}:${p.storagePath}`);
        const list = pathsByBucket.get(bucket) || [];
        list.push(p.storagePath);
        pathsByBucket.set(bucket, list);
      }
    }
    writeLocalFallback(id, { noteText: '', photos: [] });
  }

  if (supabase) {
    for (const [bucket, paths] of pathsByBucket.entries()) {
      const unique = [...new Set(paths)];
      if (unique.length === 0) continue;
      try {
        await supabase.storage.from(bucket).remove(unique);
      } catch (err) {
        console.error(`Failed to delete order note images from ${bucket}:`, err);
      }
    }

    if (adminNotesTableAvailable) {
      try {
        await supabase.from('order_admin_notes').delete().in('order_id', ids);
      } catch (err) {
        console.error('Failed to delete order_admin_notes rows:', err);
      }
    }
  }
}
