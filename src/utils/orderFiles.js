// src/utils/orderFiles.js
// Parses comma-separated order file URLs / external links and [PARTS:...] metadata tags.

export function parsePartsFromNotes(notes = '') {
  const match = String(notes || '').match(/\[PARTS:(.*?)\](?=\s*(?:\[|$))/i);
  if (!match) return [];

  return match[1]
    .split('|')
    .map(chunk => chunk.trim())
    .filter(Boolean)
    .map((chunk) => {
      const m = chunk.match(/^(.*?)\s+x(\d+)(?:\s*\(([^)]+)\))?$/i);
      if (m) {
        return {
          name: m[1].trim(),
          quantity: parseInt(m[2], 10) || 1,
          weightText: m[3] ? m[3].trim() : ''
        };
      }
      return {
        name: chunk,
        quantity: 1,
        weightText: ''
      };
    });
}

function detectPlatform(url) {
  const lower = url.toLowerCase();
  if (lower.includes('printables.com')) return 'Printables';
  if (lower.includes('thingiverse.com')) return 'Thingiverse';
  if (lower.includes('makerworld.com')) return 'MakerWorld';
  if (lower.includes('cults3d.com')) return 'Cults3D';
  if (lower.includes('thangs.com')) return 'Thangs';
  if (lower.includes('drive.google.com')) return 'Google Drive';
  if (lower.includes('dropbox.com')) return 'Dropbox';
  if (lower.includes('onedrive.live.com') || lower.includes('1drv.ms')) return 'OneDrive';
  if (lower.includes('github.com')) return 'GitHub';
  return 'External Link';
}

function sanitizeFileNameForMatch(name) {
  return String(name || '').replace(/[^a-zA-Z0-9.\-_]/g, '_').toLowerCase();
}

export function parseOrderFiles(fileurl = '', notes = '') {
  const rawUrls = String(fileurl || '')
    .split(/[\r\n,]+/)
    .map(u => u.trim())
    .filter(Boolean);

  const parts = parsePartsFromNotes(notes);
  const usedPartIndexes = new Set();

  const files = rawUrls.map((url, index) => {
    const isSupabaseStorage = url.includes('/storage/v1/object/public/stl-files/');
    const hasModelExt = /\.(stl|3mf|zip|rar|obj|step|stp|gcode)(\?|#|$)/i.test(url);
    const isStorage = isSupabaseStorage || hasModelExt;

    let rawSegment;
    try {
      const parsed = new URL(url, typeof window !== 'undefined' ? window.location.origin : 'https://etba3ly.store');
      rawSegment = decodeURIComponent(parsed.pathname.split('/').filter(Boolean).pop() || '');
    } catch {
      rawSegment = url.split(/[?#]/)[0].split('/').filter(Boolean).pop() || '';
    }

    const cleanName = isStorage
      ? (rawSegment.replace(/^\d{10,14}-(?:\d+-)?/, '') || rawSegment || `Model_File_${index + 1}`)
      : url;

    const extMatch = isStorage ? cleanName.match(/\.([a-z0-9]+)$/i) : null;
    const ext = extMatch ? extMatch[1].toUpperCase() : (isStorage ? '3D' : 'LINK');

    let downloadUrl = url;
    if (isSupabaseStorage) {
      try {
        const u = new URL(url);
        u.searchParams.set('download', cleanName);
        downloadUrl = u.toString();
      } catch {
        downloadUrl = url;
      }
    }

    let matchedPart = null;
    if (isStorage && parts.length > 0) {
      const cleanNorm = sanitizeFileNameForMatch(cleanName);
      const exactIdx = parts.findIndex((p, pIdx) => !usedPartIndexes.has(pIdx) && sanitizeFileNameForMatch(p.name) === cleanNorm);
      if (exactIdx >= 0) {
        usedPartIndexes.add(exactIdx);
        matchedPart = parts[exactIdx];
      } else if (index < parts.length && !usedPartIndexes.has(index)) {
        usedPartIndexes.add(index);
        matchedPart = parts[index];
      }
    }

    return {
      index,
      url,
      downloadUrl,
      isStorage,
      isSupabaseStorage,
      displayName: isStorage ? cleanName : `${detectPlatform(url)}: ${url.replace(/^https?:\/\//i, '')}`,
      rawFileName: cleanName,
      ext,
      platform: isSupabaseStorage ? ext : detectPlatform(url),
      isDownloadable: isStorage,
      quantity: matchedPart?.quantity || 1,
      weightText: matchedPart?.weightText || ''
    };
  });

  const downloadableFiles = files.filter(f => f.isStorage);

  return {
    files,
    downloadableFiles,
    parts
  };
}
