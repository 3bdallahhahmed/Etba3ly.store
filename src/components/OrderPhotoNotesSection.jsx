// src/components/OrderPhotoNotesSection.jsx
// Admin-only internal text note and multi-photo note uploader + native <dialog> zoom lightbox
// for the Order Inspector's Specifications tab. Strictly zero emojis.

import React, { useState, useEffect, useRef, useId, useCallback } from 'react';
import { formatFileSize } from '../utils/storeImageOptimizer';
import { formatOrderDateTime } from '../utils/orderTimestamps';
import {
  fetchOrderAdminNote,
  saveOrderAdminNoteRecord,
  uploadOrderNotePhotos,
  removeOrderNotePhoto,
} from '../utils/orderAdminNotes';

const NoteIcons = {
  Camera: () => (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
      <circle cx="12" cy="13" r="4" />
    </svg>
  ),
  Upload: () => (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
      <polyline points="17 8 12 3 7 8" />
      <line x1="12" y1="3" x2="12" y2="15" />
    </svg>
  ),
  Trash: () => (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
      <path d="M10 11v6" />
      <path d="M14 11v6" />
      <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
    </svg>
  ),
  Expand: () => (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="15 3 21 3 21 9" />
      <polyline points="9 21 3 21 3 15" />
      <line x1="21" y1="3" x2="14" y2="10" />
      <line x1="3" y1="21" x2="10" y2="14" />
    </svg>
  ),
  Lock: () => (
    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </svg>
  ),
  ChevronLeft: () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="15 18 9 12 15 6" />
    </svg>
  ),
  ChevronRight: () => (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  ),
};

export default function OrderPhotoNotesSection({
  orderId,
  isPersisted,
  supabase,
  theme,
  isAppleDark,
  addToast,
}) {
  const fileInputRef = useRef(null);
  const dialogRef = useRef(null);
  const lightboxTitleId = useId();
  const noteTextareaId = useId();

  const [loading, setLoading] = useState(true);
  const [noteDraft, setNoteDraft] = useState('');
  const [savedNoteText, setSavedNoteText] = useState('');
  const [photos, setPhotos] = useState([]);
  const [savingNote, setSavingNote] = useState(false);
  const [uploadingState, setUploadingState] = useState(null); // { label, current, total } | null
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [deletingPhotoId, setDeletingPhotoId] = useState(null);

  // Lightbox state
  const [lightboxIndex, setLightboxIndex] = useState(null);
  const [isZoomed, setIsZoomed] = useState(false);

  // Keep latest record in ref for async paste/caption callbacks
  const latestRecordRef = useRef({ noteText: '', photos: [] });
  useEffect(() => {
    latestRecordRef.current = { noteText: noteDraft, photos };
  }, [noteDraft, photos]);

  // Initial load for this order
  useEffect(() => {
    let cancelled = false;
    if (!isPersisted || !orderId) {
      setLoading(false);
      return () => {};
    }
    setLoading(true);
    fetchOrderAdminNote(supabase, orderId)
      .then((rec) => {
        if (cancelled) return;
        setNoteDraft(rec.noteText || '');
        setSavedNoteText(rec.noteText || '');
        setPhotos(rec.photos || []);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Failed to load order admin notes:', err);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [supabase, orderId, isPersisted]);

  const handleSaveTextNote = useCallback(
    async (overrideText) => {
      if (!isPersisted || !orderId) return;
      const textToSave = overrideText !== undefined ? overrideText : latestRecordRef.current.noteText;
      if (textToSave === savedNoteText) return;

      setSavingNote(true);
      try {
        const saved = await saveOrderAdminNoteRecord(supabase, orderId, {
          noteText: textToSave,
          photos: latestRecordRef.current.photos,
        });
        setSavedNoteText(saved.noteText);
        setPhotos(saved.photos);
      } catch (err) {
        console.error('Failed to save admin note:', err);
        addToast?.('Failed to save admin note: ' + (err.message || 'Unknown error'), 'error');
      } finally {
        setSavingNote(false);
      }
    },
    [isPersisted, orderId, savedNoteText, supabase, addToast]
  );

  const handleFilesSelected = useCallback(
    async (rawFiles, sourceLabel = 'upload') => {
      if (!isPersisted || !orderId) {
        addToast?.('Please wait a moment for the order to finish saving first.', 'info');
        return;
      }
      const imageFiles = Array.from(rawFiles || []).filter(
        (f) => f && typeof f.type === 'string' && f.type.startsWith('image/')
      );
      if (imageFiles.length === 0) {
        addToast?.('Please choose an image file (PNG, JPG, WebP, or GIF).', 'error');
        return;
      }

      setUploadingState({
        label: sourceLabel === 'paste' ? 'Optimizing pasted screenshot...' : 'Optimizing photo...',
        current: 1,
        total: imageFiles.length,
      });

      try {
        const newHydratedPhotos = await uploadOrderNotePhotos(supabase, orderId, imageFiles, {
          onProgress: ({ index, total, stage }) => {
            setUploadingState({
              label: stage === 'optimizing' ? 'Optimizing 1920px WebP...' : 'Uploading to private vault...',
              current: index + 1,
              total,
            });
          },
        });

        const mergedPhotos = [...latestRecordRef.current.photos, ...newHydratedPhotos];
        const saved = await saveOrderAdminNoteRecord(supabase, orderId, {
          noteText: latestRecordRef.current.noteText,
          photos: mergedPhotos,
        });
        setSavedNoteText(saved.noteText);
        setPhotos(saved.photos);
        addToast?.(
          sourceLabel === 'paste'
            ? `Pasted ${newHydratedPhotos.length === 1 ? 'screenshot' : `${newHydratedPhotos.length} screenshots`} to order notes`
            : `Uploaded ${newHydratedPhotos.length} photo ${newHydratedPhotos.length === 1 ? 'note' : 'notes'}`,
          'success'
        );
      } catch (err) {
        console.error('Photo note upload failed:', err);
        addToast?.('Photo upload failed: ' + (err.message || 'Check admin sign-in'), 'error');
      } finally {
        setUploadingState(null);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
      }
    },
    [isPersisted, orderId, supabase, addToast]
  );

  // Ctrl+V clipboard screenshot paste listener while Specifications tab is open
  useEffect(() => {
    const onPaste = (e) => {
      const items = e.clipboardData?.items;
      if (!items || items.length === 0) return;

      const pastedImages = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.kind === 'file' && item.type && item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
            const namedFile = new File([blob], `Sliced_Plate_${stamp}.png`, {
              type: blob.type || 'image/png',
              lastModified: Date.now(),
            });
            pastedImages.push(namedFile);
          }
        }
      }

      if (pastedImages.length > 0) {
        e.preventDefault();
        handleFilesSelected(pastedImages, 'paste');
      }
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleFilesSelected]);

  const handleUpdateCaption = async (photoId, nextCaption) => {
    const current = latestRecordRef.current.photos;
    const existing = current.find((p) => p.id === photoId);
    if (!existing || (existing.caption || '') === nextCaption) return;

    const updatedPhotos = current.map((p) =>
      p.id === photoId ? { ...p, caption: nextCaption } : p
    );
    setPhotos(updatedPhotos);

    try {
      const saved = await saveOrderAdminNoteRecord(supabase, orderId, {
        noteText: latestRecordRef.current.noteText,
        photos: updatedPhotos,
      });
      setPhotos(saved.photos);
    } catch (err) {
      console.error('Failed to update caption:', err);
      addToast?.('Failed to save caption', 'error');
    }
  };

  const handleRemovePhoto = async (photoId) => {
    if (!photoId || deletingPhotoId) return;
    setDeletingPhotoId(photoId);
    try {
      const saved = await removeOrderNotePhoto(
        supabase,
        orderId,
        latestRecordRef.current,
        photoId
      );
      setPhotos(saved.photos);
      setLightboxIndex((prevIdx) => {
        if (prevIdx === null) return null;
        if (saved.photos.length === 0) {
          dialogRef.current?.close();
          return null;
        }
        return Math.min(prevIdx, saved.photos.length - 1);
      });
      addToast?.('Photo note removed', 'info');
    } catch (err) {
      console.error('Failed to delete photo note:', err);
      addToast?.('Failed to delete photo note', 'error');
    } finally {
      setDeletingPhotoId(null);
    }
  };

  // Sync native <dialog> modal open/close & fallback light-dismiss per Modern Web Guidance
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (lightboxIndex !== null && photos[lightboxIndex]) {
      if (!dialog.open) {
        try {
          dialog.showModal();
        } catch {
          // Ignore if already open
        }
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [lightboxIndex, photos]);

  // Fallback light-dismiss for browsers without native HTMLDialogElement.prototype.closedBy
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return undefined;

    const isOutside = (e) => {
      const r = dialog.getBoundingClientRect();
      return (
        e.clientX < r.left ||
        e.clientX > r.right ||
        e.clientY < r.top ||
        e.clientY > r.bottom
      );
    };

    let pressedOutside = false;
    const onPointerDown = (e) => {
      pressedOutside = e.target === dialog && isOutside(e);
    };
    const onPointerUp = (e) => {
      if (pressedOutside && e.target === dialog && isOutside(e)) {
        dialog.close();
      }
      pressedOutside = false;
    };

    dialog.addEventListener('pointerdown', onPointerDown);
    dialog.addEventListener('pointerup', onPointerUp);
    return () => {
      dialog.removeEventListener('pointerdown', onPointerDown);
      dialog.removeEventListener('pointerup', onPointerUp);
    };
  }, []);

  // Keyboard Left/Right navigation while lightbox is open
  useEffect(() => {
    if (lightboxIndex === null || photos.length <= 1) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIsZoomed(false);
        setLightboxIndex((i) => (i === null ? null : (i - 1 + photos.length) % photos.length));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setIsZoomed(false);
        setLightboxIndex((i) => (i === null ? null : (i + 1) % photos.length));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, photos.length]);

  const isNoteDirty = noteDraft !== savedNoteText;
  const activeLightboxPhoto = lightboxIndex !== null ? photos[lightboxIndex] || null : null;

  return (
    <div
      style={{
        marginTop: 8,
        paddingTop: 14,
        borderTop: `1px solid ${theme.border}`,
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
      }}
    >
      {/* Header with Admin-Only Privacy Badge */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: theme.textSecondary,
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
          }}
        >
          Workshop Notes & Plate Photos {photos.length > 0 ? `(${photos.length})` : ''}
        </span>
        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            fontSize: 10.5,
            fontWeight: 600,
            padding: '2px 8px',
            borderRadius: 980,
            background: isAppleDark ? 'rgba(255, 255, 255, 0.07)' : 'rgba(0, 0, 0, 0.05)',
            color: theme.textSecondary,
            border: `1px solid ${theme.borderSubtle}`,
          }}
        >
          <NoteIcons.Lock />
          Admin Only
        </span>
      </div>

      {/* Optional Internal Admin Text Note */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <label
            htmlFor={noteTextareaId}
            style={{
              fontSize: 11.5,
              fontWeight: 600,
              color: theme.textSecondary,
            }}
          >
            Internal Note
          </label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {savingNote ? (
              <span style={{ fontSize: 11, color: theme.textMuted }}>Saving...</span>
            ) : isNoteDirty ? (
              <button
                type="button"
                onClick={() => handleSaveTextNote(noteDraft)}
                style={{
                  padding: '2px 10px',
                  borderRadius: 980,
                  border: 'none',
                  background: theme.accent,
                  color: '#ffffff',
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Save Note
              </button>
            ) : savedNoteText.trim() ? (
              <span style={{ fontSize: 11, color: theme.statusGreen, fontWeight: 500 }}>Saved</span>
            ) : null}
          </div>
        </div>

        <textarea
          id={noteTextareaId}
          rows={2}
          value={noteDraft}
          disabled={loading || !isPersisted}
          onChange={(e) => setNoteDraft(e.target.value)}
          onBlur={() => {
            if (noteDraft !== savedNoteText) {
              handleSaveTextNote(noteDraft);
            }
          }}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter' && !e.nativeEvent?.isComposing) {
              e.preventDefault();
              handleSaveTextNote(noteDraft);
            }
          }}
          placeholder={
            loading
              ? 'Loading workshop notes...'
              : 'Record slicer plate details, spool batch, fitment tolerances, or reminders...'
          }
          style={{
            width: '100%',
            minHeight: 62,
            padding: '8px 10px',
            borderRadius: 8,
            background: theme.canvas,
            color: theme.text,
            border: `1px solid ${isNoteDirty ? theme.accent : theme.border}`,
            fontSize: 12.5,
            lineHeight: 1.45,
            fontFamily: 'inherit',
            resize: 'vertical',
            fieldSizing: 'content',
            boxSizing: 'border-box',
          }}
        />
      </div>

      {/* Upload / Drag-and-Drop / Paste Zone */}
      <div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          multiple
          onChange={(e) => {
            if (e.target.files?.length) {
              handleFilesSelected(e.target.files, 'upload');
            }
          }}
          style={{ display: 'none' }}
        />

        <div
          onDragEnter={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDraggingOver(true);
          }}
          onDragOver={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (!isDraggingOver) setIsDraggingOver(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            e.stopPropagation();
            if (e.currentTarget.contains(e.relatedTarget)) return;
            setIsDraggingOver(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setIsDraggingOver(false);
            if (e.dataTransfer?.files?.length) {
              handleFilesSelected(e.dataTransfer.files, 'drop');
            }
          }}
          style={{
            padding: '12px',
            borderRadius: 10,
            border: `1.5px dashed ${isDraggingOver ? theme.accent : theme.border}`,
            background: isDraggingOver
              ? isAppleDark
                ? 'rgba(41, 151, 255, 0.12)'
                : 'rgba(0, 113, 227, 0.06)'
              : isAppleDark
              ? 'rgba(255, 255, 255, 0.03)'
              : 'rgba(0, 0, 0, 0.02)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            flexWrap: 'wrap',
            transition: 'border-color 0.15s ease, background 0.15s ease',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0, flex: 1 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: theme.buttonSecondaryBg,
                color: theme.accent,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <NoteIcons.Camera />
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: theme.text }}>
                {uploadingState
                  ? `${uploadingState.label} (${uploadingState.current}/${uploadingState.total})`
                  : 'Attach Sliced Plate or Print Photo'}
              </div>
              <div style={{ fontSize: 11, color: theme.textSecondary, marginTop: 1 }}>
                Drop image, click Upload, or press Ctrl+V to paste screenshot
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={Boolean(uploadingState) || !isPersisted}
            onClick={() => fileInputRef.current?.click()}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              minHeight: 34,
              padding: '6px 12px',
              borderRadius: 980,
              border: `1px solid ${theme.border}`,
              background: theme.surface,
              color: theme.text,
              fontSize: 11.5,
              fontWeight: 600,
              cursor: uploadingState ? 'wait' : 'pointer',
              opacity: uploadingState ? 0.65 : 1,
              flexShrink: 0,
            }}
          >
            <NoteIcons.Upload />
            {uploadingState ? 'Uploading...' : 'Upload Photo'}
          </button>
        </div>
      </div>

      {/* Attached Photo Notes Grid */}
      {photos.length > 0 && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(136px, 1fr))',
            gap: 10,
          }}
        >
          {photos.map((photo, idx) => (
            <div
              key={photo.id}
              style={{
                borderRadius: 10,
                border: `1px solid ${theme.border}`,
                background: theme.canvas,
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <div
                style={{
                  position: 'relative',
                  aspectRatio: '16 / 10',
                  background: isAppleDark ? '#111318' : '#e8eaed',
                  overflow: 'hidden',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setIsZoomed(false);
                    setLightboxIndex(idx);
                  }}
                  aria-label={`Inspect photo note ${photo.caption || photo.fileName || idx + 1}`}
                  style={{
                    display: 'block',
                    width: '100%',
                    height: '100%',
                    padding: 0,
                    border: 'none',
                    background: 'transparent',
                    cursor: 'zoom-in',
                  }}
                >
                  {photo.viewUrl ? (
                    <img
                      src={photo.viewUrl}
                      alt={photo.caption || photo.fileName || `Order photo note ${idx + 1}`}
                      loading="lazy"
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        display: 'block',
                      }}
                    />
                  ) : (
                    <div
                      style={{
                        width: '100%',
                        height: '100%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 11,
                        color: theme.textMuted,
                      }}
                    >
                      Preview unavailable
                    </div>
                  )}
                </button>

                {/* Expand Badge */}
                <button
                  type="button"
                  onClick={() => {
                    setIsZoomed(false);
                    setLightboxIndex(idx);
                  }}
                  title="Inspect full 1920px image"
                  aria-label="Open full image viewer"
                  style={{
                    position: 'absolute',
                    left: 6,
                    bottom: 6,
                    width: 28,
                    height: 28,
                    borderRadius: 7,
                    border: '1px solid rgba(255,255,255,0.18)',
                    background: 'rgba(0, 0, 0, 0.62)',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    backdropFilter: 'blur(6px)',
                  }}
                >
                  <NoteIcons.Expand />
                </button>

                {/* File size chip */}
                {photo.sizeBytes > 0 && (
                  <span
                    style={{
                      position: 'absolute',
                      left: 6,
                      top: 6,
                      padding: '2px 6px',
                      borderRadius: 5,
                      background: 'rgba(0, 0, 0, 0.6)',
                      color: '#f5f5f7',
                      fontSize: 10,
                      fontWeight: 600,
                      backdropFilter: 'blur(6px)',
                      pointerEvents: 'none',
                    }}
                  >
                    {formatFileSize(photo.sizeBytes)}
                  </span>
                )}

                {/* Delete button */}
                <button
                  type="button"
                  disabled={deletingPhotoId === photo.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRemovePhoto(photo.id);
                  }}
                  title="Delete photo note"
                  aria-label="Delete photo note"
                  style={{
                    position: 'absolute',
                    right: 6,
                    top: 6,
                    width: 28,
                    height: 28,
                    borderRadius: 7,
                    border: '1px solid rgba(255, 59, 48, 0.35)',
                    background: 'rgba(20, 20, 24, 0.72)',
                    color: '#ff6961',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: deletingPhotoId === photo.id ? 'wait' : 'pointer',
                    backdropFilter: 'blur(6px)',
                  }}
                >
                  <NoteIcons.Trash />
                </button>
              </div>

              {/* Per-photo optional caption input */}
              <div style={{ padding: '6px 8px' }}>
                <input
                  type="text"
                  defaultValue={photo.caption || ''}
                  key={`${photo.id}-${photo.caption || ''}`}
                  placeholder="Add caption (e.g. Plate 1)"
                  aria-label={`Caption for photo ${idx + 1}`}
                  onBlur={(e) => handleUpdateCaption(photo.id, e.target.value.trim())}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.nativeEvent?.isComposing) {
                      e.preventDefault();
                      e.currentTarget.blur();
                    }
                  }}
                  style={{
                    width: '100%',
                    border: 'none',
                    background: 'transparent',
                    color: theme.text,
                    fontSize: 11.5,
                    fontWeight: 500,
                    padding: '2px 0',
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Native <dialog> Full-Resolution Zoom Lightbox (Modern Web Guidance compliant) */}
      <dialog
        ref={dialogRef}
        className="order-note-lightbox"
        {...({ closedby: 'any' })}
        aria-labelledby={lightboxTitleId}
        onClose={() => {
          if (dialogRef.current) {
            dialogRef.current.returnValue = '';
          }
          setIsZoomed(false);
          setLightboxIndex(null);
        }}
      >
        {activeLightboxPhoto && (
          <div className="order-note-lightbox-shell">
            {/* Top Bar */}
            <div className="order-note-lightbox-topbar">
              <div style={{ minWidth: 0 }}>
                <h1
                  id={lightboxTitleId}
                  style={{
                    margin: 0,
                    fontSize: 14,
                    fontWeight: 600,
                    color: '#f5f5f7',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {activeLightboxPhoto.caption || activeLightboxPhoto.fileName || 'Order Photo Note'}
                </h1>
                <div style={{ fontSize: 11.5, color: 'rgba(245, 245, 247, 0.68)', marginTop: 2 }}>
                  {photos.length > 1 ? `Photo ${lightboxIndex + 1} of ${photos.length} · ` : ''}
                  {activeLightboxPhoto.width && activeLightboxPhoto.height
                    ? `${activeLightboxPhoto.width}x${activeLightboxPhoto.height} · `
                    : ''}
                  {activeLightboxPhoto.createdAt
                    ? formatOrderDateTime(activeLightboxPhoto.createdAt)
                    : ''}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={() => setIsZoomed((z) => !z)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 980,
                    border: '1px solid rgba(255,255,255,0.2)',
                    background: isZoomed ? '#0071e3' : 'rgba(255,255,255,0.1)',
                    color: '#ffffff',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {isZoomed ? 'Fit to Screen' : 'Zoom 2x'}
                </button>

                {activeLightboxPhoto.viewUrl && (
                  <a
                    href={activeLightboxPhoto.viewUrl}
                    target="_blank"
                    rel="noreferrer"
                    style={{
                      padding: '6px 12px',
                      borderRadius: 980,
                      border: '1px solid rgba(255,255,255,0.2)',
                      background: 'rgba(255,255,255,0.1)',
                      color: '#ffffff',
                      fontSize: 12,
                      fontWeight: 600,
                      textDecoration: 'none',
                    }}
                  >
                    Open Tab
                  </a>
                )}

                <button
                  type="button"
                  disabled={deletingPhotoId === activeLightboxPhoto.id}
                  onClick={() => handleRemovePhoto(activeLightboxPhoto.id)}
                  style={{
                    padding: '6px 12px',
                    borderRadius: 980,
                    border: '1px solid rgba(255, 59, 48, 0.35)',
                    background: 'rgba(255, 59, 48, 0.16)',
                    color: '#ff6961',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Delete
                </button>

                <button
                  type="button"
                  autoFocus
                  onClick={() => dialogRef.current?.close()}
                  aria-label="Close photo preview"
                  style={{
                    minWidth: 36,
                    height: 36,
                    padding: '0 12px',
                    borderRadius: 980,
                    border: '1px solid rgba(255,255,255,0.22)',
                    background: 'rgba(255,255,255,0.14)',
                    color: '#ffffff',
                    fontSize: 12.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Close
                </button>
              </div>
            </div>

            {/* Main Viewport */}
            <div className="order-note-lightbox-stage">
              {photos.length > 1 && (
                <button
                  type="button"
                  aria-label="Previous photo"
                  onClick={() => {
                    setIsZoomed(false);
                    setLightboxIndex((i) => (i - 1 + photos.length) % photos.length);
                  }}
                  className="order-note-lightbox-nav order-note-lightbox-nav-prev"
                >
                  <NoteIcons.ChevronLeft />
                </button>
              )}

              <div
                className={`order-note-lightbox-canvas ${isZoomed ? 'is-zoomed' : ''}`}
                onClick={() => setIsZoomed((z) => !z)}
                title={isZoomed ? 'Click to fit to screen' : 'Click to zoom in 2x and inspect slicer text'}
              >
                {activeLightboxPhoto.viewUrl && (
                  <img
                    src={activeLightboxPhoto.viewUrl}
                    alt={activeLightboxPhoto.caption || activeLightboxPhoto.fileName || 'Order photo note'}
                    style={
                      isZoomed
                        ? {
                            width: activeLightboxPhoto.width
                              ? `${Math.max(1200, activeLightboxPhoto.width)}px`
                              : '1600px',
                            maxWidth: 'none',
                            maxHeight: 'none',
                            cursor: 'zoom-out',
                          }
                        : {
                            maxWidth: '100%',
                            maxHeight: '78vh',
                            objectFit: 'contain',
                            cursor: 'zoom-in',
                          }
                    }
                  />
                )}
              </div>

              {photos.length > 1 && (
                <button
                  type="button"
                  aria-label="Next photo"
                  onClick={() => {
                    setIsZoomed(false);
                    setLightboxIndex((i) => (i + 1) % photos.length);
                  }}
                  className="order-note-lightbox-nav order-note-lightbox-nav-next"
                >
                  <NoteIcons.ChevronRight />
                </button>
              )}
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
}
