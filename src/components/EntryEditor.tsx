import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Check,
  Cloud,
  CloudOff,
  Columns2,
  Eye,
  Globe,
  Heading2,
  ImagePlus,
  Italic,
  Link2,
  List,
  Loader2,
  Lock,
  PenLine,
  Quote,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { AuthenticatedImage, getCoverImageStyle } from '@/components/AuthenticatedImage';
import { MarkdownContent, type TextAlignment } from '@/components/MarkdownContent';
import { useChapters, useTags } from '@/hooks/useSiteSettings';
import { isFirebaseConfigured } from '@/lib/firebase';
import { createNewEntryId, moveEntryToTrash, saveEntry } from '@/services/entries';
import {
  deleteMediaAsset,
  isAuthenticatedMedia,
  promotePrivateCoverToPublic,
  uploadEntryCover,
  uploadEntryInlineImage,
  validateImageFile,
} from '@/services/media';
import {
  MOOD_OPTIONS,
  type EntryAttachment,
  type EntryStatus,
  type EntryVisibility,
  type JournalEntry,
  type MediaAsset,
  type MoodKey,
} from '@/types/journal';
import { countWords, estimateReadingTime, todayIsoDate } from '@/utils/text';

interface EntryEditorProps {
  initialEntry?: JournalEntry | null;
  mode: 'create' | 'edit';
}

type AutosaveState = 'idle' | 'local' | 'syncing' | 'saved' | 'error';

interface LocalDraftPayload {
  entryId: string | null;
  title: string;
  excerpt: string;
  content: string;
  coverImage: MediaAsset | null;
  attachments: EntryAttachment[];
  chapterId: string | null;
  tags: string[];
  mood: MoodKey | null;
  storyDate: string;
  status: EntryStatus;
  visibility: EntryVisibility;
  savedAt: string;
}

export function EntryEditor({ initialEntry, mode }: EntryEditorProps) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { data: chapters = [] } = useChapters();
  const { data: existingTags = [] } = useTags();

  const storageKey = useMemo(
    () => (mode === 'edit' && initialEntry ? `owlleeve:draft:${initialEntry.id}` : 'owlleeve:draft:new'),
    [mode, initialEntry]
  );

  // Restore unsaved local draft if available (for new entries, or newer local edits)
  const initialLocal = useMemo<LocalDraftPayload | null>(() => {
    try {
      const raw = localStorage.getItem(storageKey);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as LocalDraftPayload;
      if (mode === 'edit' && initialEntry?.updatedAt && parsed.savedAt) {
        if (new Date(parsed.savedAt).getTime() <= new Date(initialEntry.updatedAt).getTime()) {
          return null;
        }
      }
      return parsed;
    } catch {
      return null;
    }
  }, [mode, initialEntry?.updatedAt, storageKey]);

  const [entryId, setEntryId] = useState<string | null>(
    initialEntry?.id ?? initialLocal?.entryId ?? null
  );
  const [title, setTitle] = useState(initialEntry?.title ?? initialLocal?.title ?? '');
  const [excerpt, setExcerpt] = useState(initialEntry?.excerpt ?? initialLocal?.excerpt ?? '');
  const [content, setContent] = useState(initialEntry?.content ?? initialLocal?.content ?? '');
  // In edit mode, Firestore is always the sole source of truth for coverImage
  // so stale localStorage drafts can never overwrite it with a deleted Cloudinary URL.
  const [coverImage, setCoverImage] = useState<MediaAsset | null>(
    mode === 'edit'
      ? (initialEntry?.coverImage ?? null)
      : (initialEntry?.coverImage ?? initialLocal?.coverImage ?? null)
  );
  const [attachments, setAttachments] = useState<EntryAttachment[]>(
    initialEntry?.attachments ?? initialLocal?.attachments ?? []
  );
  const [chapterId, setChapterId] = useState<string | null>(
    initialEntry?.chapterId ?? initialLocal?.chapterId ?? null
  );
  const [tags, setTags] = useState<string[]>(initialEntry?.tags ?? initialLocal?.tags ?? []);
  const [tagInput, setTagInput] = useState('');
  const [mood, setMood] = useState<MoodKey | null>(initialEntry?.mood ?? initialLocal?.mood ?? null);
  const [storyDate, setStoryDate] = useState(
    initialEntry?.storyDate ?? initialLocal?.storyDate ?? todayIsoDate()
  );
  const [status, setStatus] = useState<EntryStatus>(
    initialEntry?.status ?? initialLocal?.status ?? 'draft'
  );
  const [visibility, setVisibility] = useState<EntryVisibility>(
    initialEntry?.visibility ?? initialLocal?.visibility ?? 'private'
  );

  const [focused, setFocused] = useState(false);
  const [activeTab, setActiveTab] = useState<'write' | 'split' | 'preview'>('write');
  const [autosaveState, setAutosaveState] = useState<AutosaveState>('idle');
  const [lastSavedTime, setLastSavedTime] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [pendingCoverFile, setPendingCoverFile] = useState<File | null>(null);
  const [pendingCoverPreview, setPendingCoverPreview] = useState<string | null>(null);
  const [pendingCoverFrame, setPendingCoverFrame] = useState<{ focalX: number; focalY: number; zoom: number }>({
    focalX: 50,
    focalY: 50,
    zoom: 1,
  });
  const [adjustingCover, setAdjustingCover] = useState(false);
  const coverDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    initFocalX: number;
    initFocalY: number;
    width: number;
    height: number;
  } | null>(null);
  const [uploadingInline, setUploadingInline] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    return () => {
      if (pendingCoverPreview) URL.revokeObjectURL(pendingCoverPreview);
    };
  }, [pendingCoverPreview]);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const hasInteractedRef = useRef(false);
  const debounceTimerRef = useRef<number | null>(null);
  const lastSyncedSnapshotRef = useRef<string>('');

  // Auto-grow writing area height flexibly as content grows
  useEffect(() => {
    const el = textareaRef.current;
    if (!el || activeTab === 'preview') return;
    el.style.height = 'auto';
    const minH = window.innerWidth <= 640 ? 280 : 400;
    el.style.height = `${Math.max(minH, el.scrollHeight)}px`;
  }, [content, activeTab, focused]);

  const editableSnapshot = useMemo(
    () =>
      JSON.stringify({
        title,
        excerpt,
        content,
        coverImage,
        attachments,
        chapterId,
        tags,
        mood,
        storyDate,
        status,
        visibility,
      }),
    [title, excerpt, content, coverImage, attachments, chapterId, tags, mood, storyDate, status, visibility]
  );

  const wordCount = useMemo(() => countWords(content), [content]);
  const readingMinutes = useMemo(() => estimateReadingTime(wordCount), [wordCount]);
  const selectedChapterName = useMemo(
    () => chapters.find((c) => c.id === chapterId)?.name ?? null,
    [chapters, chapterId]
  );

  const persistToFirestore = useCallback(
    async (overrides?: {
      status?: EntryStatus;
      visibility?: EntryVisibility;
      coverImage?: MediaAsset | null;
      id?: string;
    }) => {
      if (!isFirebaseConfigured) return null;
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
        debounceTimerRef.current = null;
      }
      const effectiveStatus = overrides?.status ?? status;
      const effectiveVisibility = overrides?.visibility ?? visibility;
      let effectiveCover =
        overrides && 'coverImage' in overrides ? (overrides.coverImage ?? null) : coverImage;
      const effectiveId = overrides?.id ?? entryId ?? undefined;

      setAutosaveState('syncing');
      setErrorMsg(null);
      try {
        // If entry is Public but cover was originally uploaded while Private,
        // automatically promote the cover to Public so Guests/mobile can load it.
        if (effectiveVisibility === 'public' && effectiveCover && isAuthenticatedMedia(effectiveCover)) {
          const targetId = effectiveId || createNewEntryId();
          effectiveCover = await promotePrivateCoverToPublic(targetId, effectiveCover);
          setCoverImage(effectiveCover);
        }

        const saved = await saveEntry({
          id: effectiveId,
          title,
          excerpt,
          content,
          coverImage: effectiveCover,
          attachments,
          chapterId,
          chapterName: selectedChapterName,
          tags,
          mood,
          storyDate,
          status: effectiveStatus,
          visibility: effectiveVisibility,
        });

        setEntryId(saved.id);
        setStatus(saved.status);
        setVisibility(saved.visibility);
        const syncedPayload = {
          title,
          excerpt,
          content,
          coverImage: effectiveCover,
          attachments,
          chapterId,
          tags,
          mood,
          storyDate,
          status: saved.status,
          visibility: saved.visibility,
        };
        lastSyncedSnapshotRef.current = JSON.stringify(syncedPayload);
        try {
          localStorage.setItem(
            storageKey,
            JSON.stringify({
              entryId: saved.id,
              ...syncedPayload,
              savedAt: new Date().toISOString(),
            })
          );
        } catch {
          // Ignore quota errors
        }
        setAutosaveState('saved');
        setLastSavedTime(
          new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        );

        await queryClient.invalidateQueries({ queryKey: ['archive'] });
        await queryClient.invalidateQueries({ queryKey: ['owner-entries'] });
        await queryClient.invalidateQueries({ queryKey: ['entry-detail'] });

        return saved;
      } catch (err) {
        setAutosaveState('error');
        setErrorMsg(err instanceof Error ? err.message : 'Failed to sync with Firestore.');
        return null;
      }
    },
    [
      entryId,
      title,
      excerpt,
      content,
      coverImage,
      attachments,
      chapterId,
      selectedChapterName,
      tags,
      mood,
      storyDate,
      status,
      visibility,
      storageKey,
      queryClient,
    ]
  );

  // Immediate localStorage persistence + 2.5s debounced Firestore sync
  useEffect(() => {
    if (!hasInteractedRef.current) return;
    if (editableSnapshot === lastSyncedSnapshotRef.current) return;

    const payload: LocalDraftPayload = {
      entryId,
      title,
      excerpt,
      content,
      coverImage,
      attachments,
      chapterId,
      tags,
      mood,
      storyDate,
      status,
      visibility,
      savedAt: new Date().toISOString(),
    };

    try {
      localStorage.setItem(storageKey, JSON.stringify(payload));
      setAutosaveState('local');
    } catch {
      // Ignore quota errors
    }

    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
    }

    const hasContent = Boolean(title.trim() || content.trim());
    if (isFirebaseConfigured && hasContent) {
      debounceTimerRef.current = window.setTimeout(() => {
        void persistToFirestore();
      }, 2500);
    }

    return () => {
      if (debounceTimerRef.current) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, [editableSnapshot, entryId, storageKey, persistToFirestore, title, excerpt, content, coverImage, attachments, chapterId, tags, mood, storyDate, status, visibility]);

  const markDirty = () => {
    hasInteractedRef.current = true;
  };

  const insertMarkdown = (before: string, after = '', placeholder = '') => {
    const el = textareaRef.current;
    if (!el) {
      markDirty();
      setContent((prev) => `${prev}${before}${placeholder}${after}`);
      return;
    }
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const rawSelected = content.slice(start, end);

    // Toggle off inline wrapper (e.g. **bold** or *italic*) when already wrapped
    if (after && rawSelected) {
      const hasOuterWrap =
        start >= before.length &&
        content.slice(start - before.length, start) === before &&
        content.slice(end, end + after.length) === after;
      if (hasOuterWrap) {
        const next = `${content.slice(0, start - before.length)}${rawSelected}${content.slice(end + after.length)}`;
        markDirty();
        setContent(next);
        window.requestAnimationFrame(() => {
          el.focus();
          el.setSelectionRange(start - before.length, end - before.length);
        });
        return;
      }
      if (
        rawSelected.length >= before.length + after.length &&
        rawSelected.startsWith(before) &&
        rawSelected.endsWith(after)
      ) {
        const unwrapped = rawSelected.slice(before.length, rawSelected.length - after.length);
        const next = `${content.slice(0, start)}${unwrapped}${content.slice(end)}`;
        markDirty();
        setContent(next);
        window.requestAnimationFrame(() => {
          el.focus();
          el.setSelectionRange(start, start + unwrapped.length);
        });
        return;
      }
    }

    const selected = rawSelected || placeholder;
    const next = `${content.slice(0, start)}${before}${selected}${after}${content.slice(end)}`;
    markDirty();
    setContent(next);
    window.requestAnimationFrame(() => {
      el.focus();
      if (!rawSelected && placeholder) {
        el.setSelectionRange(start + before.length, start + before.length + placeholder.length);
      } else {
        const cursor = start + before.length + selected.length;
        el.setSelectionRange(cursor, cursor);
      }
    });
  };

  const applyAlignment = (align: TextAlignment) => {
    const el = textareaRef.current;
    if (!el) {
      markDirty();
      setContent((prev) => `${prev}${prev && !prev.endsWith('\n') ? '\n' : ''}:::${align}\n\n:::`);
      return;
    }

    let start = el.selectionStart;
    let end = el.selectionEnd;

    // If nothing is selected, target the current paragraph block
    if (start === end) {
      const beforeCursor = content.slice(0, start);
      const afterCursor = content.slice(end);
      const prevBreak = beforeCursor.lastIndexOf('\n\n');
      const nextBreak = afterCursor.indexOf('\n\n');
      start = prevBreak === -1 ? 0 : prevBreak + 2;
      end = nextBreak === -1 ? content.length : end + nextBreak;
    }

    const rawTarget = content.slice(start, end);
    const trimmedTarget = rawTarget.trim();

    if (!trimmedTarget) {
      const openTag = `:::${align}\n`;
      const closeTag = `\n:::`;
      const next = `${content.slice(0, start)}${openTag}${closeTag}${content.slice(end)}`;
      markDirty();
      setContent(next);
      window.requestAnimationFrame(() => {
        el.focus();
        const cursor = start + openTag.length;
        el.setSelectionRange(cursor, cursor);
      });
      return;
    }

    const existingMatch = trimmedTarget.match(
      /^:::(left|center|right|justify)\s*\r?\n([\s\S]*?)\r?\n:::$/
    );

    let replacement: string;
    if (existingMatch) {
      const existingAlign = existingMatch[1] as TextAlignment;
      const inner = existingMatch[2];
      // Clicking the same alignment again unwraps back to normal text
      replacement = existingAlign === align ? inner : `:::${align}\n${inner}\n:::`;
    } else {
      replacement = `:::${align}\n${trimmedTarget}\n:::`;
    }

    const next = `${content.slice(0, start)}${replacement}${content.slice(end)}`;
    markDirty();
    setContent(next);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start, start + replacement.length);
    });
  };

  const handleEditorKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;

    const key = e.key.toLowerCase();
    if (!e.shiftKey && !e.altKey) {
      if (key === 'b') {
        e.preventDefault();
        insertMarkdown('**', '**', 'bold text');
        return;
      }
      if (key === 'i') {
        e.preventDefault();
        insertMarkdown('*', '*', 'italic text');
        return;
      }
      if (key === 'k') {
        e.preventDefault();
        insertMarkdown('[', '](https://)', 'link text');
        return;
      }
      if (key === 's') {
        e.preventDefault();
        if (isFirebaseConfigured && (title.trim() || content.trim())) {
          void persistToFirestore();
        }
        return;
      }
    }

    if (e.shiftKey && !e.altKey) {
      if (e.code === 'Digit2') {
        e.preventDefault();
        insertMarkdown('## ', '', 'Section heading');
        return;
      }
      if (e.code === 'Digit8') {
        e.preventDefault();
        insertMarkdown('- ', '', 'List item');
        return;
      }
      if (e.code === 'Period') {
        e.preventDefault();
        insertMarkdown('> ', '', 'A quiet thought');
        return;
      }
      if (key === 'l') {
        e.preventDefault();
        applyAlignment('left');
        return;
      }
      if (key === 'e') {
        e.preventDefault();
        applyAlignment('center');
        return;
      }
      if (key === 'r') {
        e.preventDefault();
        applyAlignment('right');
        return;
      }
      if (key === 'j') {
        e.preventDefault();
        applyAlignment('justify');
      }
    }
  };

  const handleCoverSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const validationError = validateImageFile(file);
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }
    setErrorMsg(null);
    if (pendingCoverPreview) URL.revokeObjectURL(pendingCoverPreview);
    setPendingCoverFile(file);
    setPendingCoverPreview(URL.createObjectURL(file));
    setPendingCoverFrame({ focalX: 50, focalY: 50, zoom: 1 });
  };

  const handleCancelPendingCover = () => {
    if (pendingCoverPreview) URL.revokeObjectURL(pendingCoverPreview);
    setPendingCoverFile(null);
    setPendingCoverPreview(null);
    setPendingCoverFrame({ focalX: 50, focalY: 50, zoom: 1 });
  };

  const updateUploadedCoverFrame = (patch: Partial<{ focalX: number; focalY: number; zoom: number }>) => {
    setCoverImage((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        focalX: patch.focalX ?? prev.focalX ?? 50,
        focalY: patch.focalY ?? prev.focalY ?? 50,
        zoom: patch.zoom ?? prev.zoom ?? 1,
      };
    });
    markDirty();
  };

  const startCoverDrag = (
    e: PointerEvent<HTMLDivElement>,
    current: { focalX: number; focalY: number }
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.setPointerCapture(e.pointerId);
    coverDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      initFocalX: current.focalX,
      initFocalY: current.focalY,
      width: Math.max(1, rect.width),
      height: Math.max(1, rect.height),
    };
  };

  const moveCoverDrag = (
    e: PointerEvent<HTMLDivElement>,
    apply: (next: { focalX: number; focalY: number }) => void
  ) => {
    const drag = coverDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dxPct = ((e.clientX - drag.startX) / drag.width) * 100;
    const dyPct = ((e.clientY - drag.startY) / drag.height) * 100;
    const focalX = Math.round(Math.min(100, Math.max(0, drag.initFocalX - dxPct)));
    const focalY = Math.round(Math.min(100, Math.max(0, drag.initFocalY - dyPct)));
    apply({ focalX, focalY });
  };

  const endCoverDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (coverDragRef.current?.pointerId === e.pointerId) {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      coverDragRef.current = null;
    }
  };

  const handleConfirmCoverUpload = async () => {
    if (!pendingCoverFile) return;
    if (!isFirebaseConfigured) {
      setErrorMsg('Configure Firebase first to upload cover images.');
      return;
    }

    setUploadingCover(true);
    setErrorMsg(null);
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    let newlyUploaded: MediaAsset | null = null;
    try {
      const targetId = entryId || createNewEntryId();
      const previousPublicId = coverImage?.publicId;
      const uploaded = await uploadEntryCover(targetId, pendingCoverFile, visibility);
      newlyUploaded = {
        ...uploaded,
        focalX: pendingCoverFrame.focalX,
        focalY: pendingCoverFrame.focalY,
        zoom: pendingCoverFrame.zoom,
      };

      // Persist the new cover reference to Firestore BEFORE deleting the old asset
      const saved = await persistToFirestore({ id: targetId, coverImage: newlyUploaded });
      if (!saved || saved.coverImage?.publicId !== newlyUploaded.publicId) {
        // Roll back orphan upload so old cover remains intact
        await deleteMediaAsset(newlyUploaded.publicId).catch(() => {});
        throw new Error('Could not save new cover image to Firestore. Previous cover was kept.');
      }

      setCoverImage(saved.coverImage);
      handleCancelPendingCover();

      if (previousPublicId && previousPublicId !== saved.coverImage.publicId) {
        void deleteMediaAsset(previousPublicId).catch(() => {});
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Cover upload failed.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleRemoveCover = async () => {
    const oldPublicId = coverImage?.publicId;
    if (!oldPublicId) {
      setCoverImage(null);
      return;
    }

    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setUploadingCover(true);
    setErrorMsg(null);
    try {
      if (entryId && isFirebaseConfigured) {
        const saved = await persistToFirestore({ coverImage: null });
        if (!saved) {
          throw new Error('Failed to remove cover reference in Firestore.');
        }
      }
      setCoverImage(null);
      void deleteMediaAsset(oldPublicId).catch(() => {});
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to remove cover image.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleInlineImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !isFirebaseConfigured) return;

    const validationError = validateImageFile(file);
    if (validationError) {
      setErrorMsg(validationError);
      return;
    }

    setUploadingInline(true);
    setErrorMsg(null);
    try {
      const targetId = entryId || createNewEntryId();
      if (!entryId) setEntryId(targetId);
      const uploaded = await uploadEntryInlineImage(targetId, visibility, file);
      const safeAlt = uploaded.name.replace(/[\[\]]/g, '').trim() || 'image';
      markDirty();
      setAttachments((prev) => [...prev, uploaded]);
      insertMarkdown(`![${safeAlt}](${uploaded.secureUrl})`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingInline(false);
    }
  };

  const inlinePhotos = useMemo(() => {
    const items: Array<{
      key: string;
      alt: string;
      url: string;
      attachment?: EntryAttachment;
    }> = [];
    const seenUrls = new Set<string>();

    for (const att of attachments) {
      seenUrls.add(att.secureUrl);
      items.push({
        key: att.publicId || att.secureUrl,
        alt: att.name || 'Photo',
        url: att.secureUrl,
        attachment: att,
      });
    }

    const mdImgRegex = /!\[([^\]]*)\]\(([^)\s]+)\)/g;
    let match: RegExpExecArray | null;
    while ((match = mdImgRegex.exec(content)) !== null) {
      const alt = match[1] || 'Photo';
      const url = match[2];
      if (!seenUrls.has(url)) {
        seenUrls.add(url);
        items.push({ key: url, alt, url });
      }
    }

    return items;
  }, [attachments, content]);

  const handleRemoveInlinePhoto = async (url: string, attachment?: EntryAttachment) => {
    const escapedUrl = url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const mdPattern = new RegExp(`\\n?!\\[[^\\]]*\\]\\(${escapedUrl}\\)\\n?`, 'g');
    markDirty();
    setContent((prev) => prev.replace(mdPattern, '\n').replace(/^\n+/, ''));
    if (attachment) {
      setAttachments((prev) => prev.filter((a) => a.publicId !== attachment.publicId));
      void deleteMediaAsset(attachment.publicId).catch(() => {});
    }
  };

  const addTag = (raw: string) => {
    const clean = raw.trim().toLowerCase().replace(/^#/, '');
    if (!clean || tags.includes(clean)) return;
    markDirty();
    setTags((prev) => [...prev, clean]);
    setTagInput('');
  };

  const removeTag = (tagToRemove: string) => {
    markDirty();
    setTags((prev) => prev.filter((t) => t !== tagToRemove));
  };

  const handleExplicitSave = async (targetStatus: EntryStatus) => {
    if (!title.trim() && !content.trim()) {
      setErrorMsg('Write a title or some content before saving.');
      return;
    }
    if (debounceTimerRef.current) {
      window.clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    setSubmitting(true);

    let coverOverride: MediaAsset | null | undefined;
    let previousPublicId: string | undefined;
    let targetIdForSave = entryId ?? undefined;

    if (pendingCoverFile && isFirebaseConfigured) {
      try {
        const targetId = entryId || createNewEntryId();
        targetIdForSave = targetId;
        previousPublicId = coverImage?.publicId;
        const uploaded = await uploadEntryCover(targetId, pendingCoverFile, visibility);
        coverOverride = {
          ...uploaded,
          focalX: pendingCoverFrame.focalX,
          focalY: pendingCoverFrame.focalY,
          zoom: pendingCoverFrame.zoom,
        };
      } catch (err) {
        setSubmitting(false);
        setErrorMsg(err instanceof Error ? err.message : 'Cover upload failed.');
        return;
      }
    }

    const saved = await persistToFirestore({
      id: targetIdForSave,
      status: targetStatus,
      ...(coverOverride !== undefined ? { coverImage: coverOverride } : {}),
    });
    setSubmitting(false);
    if (saved) {
      if (coverOverride) {
        const persistedCover = saved.coverImage;
        if (persistedCover?.publicId === coverOverride.publicId) {
          setCoverImage(persistedCover);
          handleCancelPendingCover();
          if (previousPublicId && previousPublicId !== persistedCover.publicId) {
            void deleteMediaAsset(previousPublicId).catch(() => {});
          }
        }
      }
      try {
        localStorage.removeItem(storageKey);
      } catch {
        // Ignore
      }
      if (targetStatus === 'published') {
        navigate(`/entry/${saved.slug}`);
      } else if (mode === 'create') {
        navigate(`/edit/${saved.id}`, { replace: true });
      }
    } else if (coverOverride) {
      void deleteMediaAsset(coverOverride.publicId).catch(() => {});
    }
  };

  const handleMoveToTrash = async () => {
    if (!entryId) return;
    const confirmed = window.confirm(
      'Move this entry to Trash? You can restore it later from Settings → Trash.'
    );
    if (!confirmed) return;
    setSubmitting(true);
    try {
      await moveEntryToTrash(entryId);
      try {
        localStorage.removeItem(storageKey);
      } catch {
        // Ignore
      }
      await queryClient.invalidateQueries({ queryKey: ['archive'] });
      await queryClient.invalidateQueries({ queryKey: ['trashed-entries'] });
      navigate('/archive');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to move entry to Trash.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="editor-layout" data-focused={focused}>
      {/* Main Writing Canvas */}
      <section className="editor-main paper-surface">
        <div className="editor-topbar">
          <div className="editor-tabs">
            <button
              type="button"
              className={`editor-tab${activeTab === 'write' ? ' editor-tab--active' : ''}`}
              onClick={() => setActiveTab('write')}
            >
              <PenLine size={14} /> Write
            </button>
            <button
              type="button"
              className={`editor-tab${activeTab === 'split' ? ' editor-tab--active' : ''}`}
              onClick={() => setActiveTab('split')}
            >
              <Columns2 size={14} /> Split
            </button>
            <button
              type="button"
              className={`editor-tab${activeTab === 'preview' ? ' editor-tab--active' : ''}`}
              onClick={() => setActiveTab('preview')}
            >
              <Eye size={14} /> Preview
            </button>
          </div>

          <button type="button" className="focus-mode" aria-pressed={focused}
            onClick={() => setFocused(!focused)}>{focused ? 'Exit focus' : 'Focus'}</button>
          <div className="editor-autosave" aria-live="polite">
            {autosaveState === 'syncing' && (
              <>
                <Loader2 size={14} className="spin" /> Syncing to Firestore…
              </>
            )}
            {autosaveState === 'saved' && (
              <>
                <Check size={14} /> Saved {lastSavedTime}
              </>
            )}
            {autosaveState === 'local' && (
              <>
                <Cloud size={14} /> Saved locally · syncing soon
              </>
            )}
            {autosaveState === 'error' && (
              <span className="editor-autosave--error">
                <CloudOff size={14} /> Sync failed (saved locally)
              </span>
            )}
            {autosaveState === 'idle' && (
              <span>
                {wordCount.toLocaleString()} words · {readingMinutes} min read
              </span>
            )}
          </div>
        </div>

        {errorMsg && <div className="editor-error">{errorMsg}</div>}

        <div className={`editor-stage${activeTab === 'split' ? ' editor-stage--split' : ''}`}>
          {(activeTab === 'write' || activeTab === 'split') && (
            <div className="editor-fields">
              <input
                type="text"
                className="editor-title-input serif-title"
                placeholder="Title of your story…"
                value={title}
                onChange={(e) => {
                  markDirty();
                  setTitle(e.target.value);
                }}
              />

              <input
                type="text"
                className="editor-excerpt-input"
                placeholder="Short excerpt (optional)"
                value={excerpt}
                onChange={(e) => {
                  markDirty();
                  setExcerpt(e.target.value);
                }}
              />

              <div className="editor-canvas-card">
                <div className="editor-toolbar" role="toolbar" aria-label="Markdown formatting">
                  <button
                    type="button"
                    className="toolbar-btn"
                    title="Bold (Ctrl+B)"
                    onClick={() => insertMarkdown('**', '**', 'bold text')}
                  >
                    <Bold size={15} />
                  </button>
                  <button
                    type="button"
                    className="toolbar-btn"
                    title="Italic (Ctrl+I)"
                    onClick={() => insertMarkdown('*', '*', 'italic text')}
                  >
                    <Italic size={15} />
                  </button>
                  <button
                    type="button"
                    className="toolbar-btn"
                    title="Heading (Ctrl+Shift+2)"
                    onClick={() => insertMarkdown('## ', '', 'Section heading')}
                  >
                    <Heading2 size={15} />
                  </button>
                  <button
                    type="button"
                    className="toolbar-btn"
                    title="Quote (Ctrl+Shift+.)"
                    onClick={() => insertMarkdown('> ', '', 'A quiet thought')}
                  >
                    <Quote size={15} />
                  </button>
                  <button
                    type="button"
                    className="toolbar-btn"
                    title="Bullet list (Ctrl+Shift+8)"
                    onClick={() => insertMarkdown('- ', '', 'List item')}
                  >
                    <List size={15} />
                  </button>
                  <button
                    type="button"
                    className="toolbar-btn"
                    title="Link (Ctrl+K)"
                    onClick={() => insertMarkdown('[', '](https://)', 'link text')}
                  >
                    <Link2 size={15} />
                  </button>

                  <span className="toolbar-divider" aria-hidden="true" />

                  <button
                    type="button"
                    className="toolbar-btn"
                    title="Align left (Ctrl+Shift+L)"
                    onClick={() => applyAlignment('left')}
                  >
                    <AlignLeft size={15} />
                  </button>
                  <button
                    type="button"
                    className="toolbar-btn"
                    title="Align center (Ctrl+Shift+E)"
                    onClick={() => applyAlignment('center')}
                  >
                    <AlignCenter size={15} />
                  </button>
                  <button
                    type="button"
                    className="toolbar-btn"
                    title="Align right (Ctrl+Shift+R)"
                    onClick={() => applyAlignment('right')}
                  >
                    <AlignRight size={15} />
                  </button>
                  <button
                    type="button"
                    className="toolbar-btn"
                    title="Justify (Ctrl+Shift+J)"
                    onClick={() => applyAlignment('justify')}
                  >
                    <AlignJustify size={15} />
                  </button>

                  <span className="toolbar-divider" aria-hidden="true" />

                  <label
                    className="toolbar-btn"
                    title={
                      visibility === 'public'
                        ? 'Insert inline image (max 5 MB, WebP/JPEG)'
                        : 'Insert Private inline image (authenticated Owner-only delivery, max 5 MB)'
                    }
                  >
                    {uploadingInline ? <Loader2 size={15} className="spin" /> : <ImagePlus size={15} />}
                    <input
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(e) => void handleInlineImageUpload(e)}
                      disabled={uploadingInline}
                    />
                  </label>
                </div>

                {visibility === 'private' && (
                  <p className="editor-privacy-hint">
                    Only you can read this entry and see its photos.
                  </p>
                )}

                <textarea
                  ref={textareaRef}
                  className="editor-textarea"
                  placeholder="Begin writing in Markdown…"
                  value={content}
                  onKeyDown={handleEditorKeyDown}
                  onChange={(e) => {
                    markDirty();
                    setContent(e.target.value);
                  }}
                />

                {inlinePhotos.length > 0 && (
                  <div className="editor-photo-strip" aria-label="Uploaded photos in this entry">
                    <div className="editor-photo-strip__header">
                      <span>Photos in this story ({inlinePhotos.length})</span>
                      {activeTab === 'write' && (
                        <button
                          type="button"
                          className="editor-photo-strip__preview-btn"
                          onClick={() => setActiveTab('preview')}
                        >
                          <Eye size={13} /> View full preview
                        </button>
                      )}
                    </div>
                    <div className="editor-photo-strip__grid">
                      {inlinePhotos.map((photo) => {
                        const inText = content.includes(photo.url);
                        const safeAlt = photo.alt.replace(/[\[\]]/g, '').trim() || 'image';
                        return (
                          <div key={photo.key} className="editor-photo-card">
                            <div className="editor-photo-card__thumb">
                              <AuthenticatedImage
                                asset={photo.attachment}
                                src={photo.attachment ? undefined : photo.url}
                                alt={photo.alt}
                              />
                            </div>
                            <div className="editor-photo-card__meta">
                              <span className="editor-photo-card__name" title={photo.alt}>
                                {photo.alt}
                              </span>
                              <div className="editor-photo-card__actions">
                                {!inText && (
                                  <button
                                    type="button"
                                    className="editor-photo-card__btn"
                                    onClick={() => insertMarkdown(`![${safeAlt}](${photo.url})`)}
                                  >
                                    Insert
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="editor-photo-card__btn editor-photo-card__btn--danger"
                                  onClick={() => void handleRemoveInlinePhoto(photo.url, photo.attachment)}
                                >
                                  Remove
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {(activeTab === 'preview' || activeTab === 'split') && (
            <div className="editor-preview">
              {coverImage && (
                <div className="editor-preview__cover-wrap">
                  <AuthenticatedImage
                    asset={coverImage}
                    alt={title || 'Cover preview'}
                    className="editor-preview__cover"
                  />
                </div>
              )}
              <h1 className="serif-title" style={{ fontSize: '2.3rem', marginBottom: 18, color: 'var(--color-ice)' }}>
                {title || 'Untitled Entry'}
              </h1>
              <div className="prose">
                <MarkdownContent content={content || '*Nothing written yet.*'} />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Right Metadata & Publishing Panel */}
      <aside className="editor-sidebar paper-surface">
        <h2>Entry details</h2>
        <img className="sleepy" src="/assets/sleep.webp" alt="" />
        <div className="editor-sidebar__section">
          <span className="field__label">Visibility</span>
          <div className="visibility-options">
            <button
              type="button"
              className={`visibility-card${visibility === 'public' ? ' visibility-card--active' : ''}`}
              onClick={() => {
                markDirty();
                setVisibility('public');
              }}
            >
              <Globe size={16} />
              <div>
                <strong>Public</strong>
                <span>Readable by everyone</span>
              </div>
            </button>

            <button
              type="button"
              className={`visibility-card${visibility === 'private' ? ' visibility-card--active' : ''}`}
              onClick={() => {
                markDirty();
                setVisibility('private');
              }}
            >
              <Lock size={16} />
              <div>
                <strong>Private</strong>
                <span>Content and photos hidden</span>
              </div>
            </button>
          </div>
        </div>

        <div className="editor-sidebar__section">
          <label className="field">
            <span className="field__label">Story Date</span>
            <input
              type="date"
              className="input"
              value={storyDate}
              onChange={(e) => {
                markDirty();
                setStoryDate(e.target.value);
              }}
            />
          </label>
        </div>

        <div className="editor-sidebar__section">
          <label className="field">
            <span className="field__label">Chapter</span>
            <select
              className="select"
              value={chapterId ?? ''}
              onChange={(e) => {
                markDirty();
                setChapterId(e.target.value || null);
              }}
            >
              <option value="">No chapter</option>
              {chapters.map((ch) => (
                <option key={ch.id} value={ch.id}>
                  {ch.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="editor-sidebar__section">
          <label className="field">
            <span className="field__label">Mood</span>
            <select
              className="select"
              value={mood ?? ''}
              onChange={(e) => {
                markDirty();
                setMood((e.target.value as MoodKey) || null);
              }}
            >
              <option value="">Select mood</option>
              {MOOD_OPTIONS.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="editor-sidebar__section">
          <span className="field__label">Tags</span>
          <div className="tag-input-row">
            <input
              type="text"
              className="input"
              placeholder="Add tag & press Enter"
              value={tagInput}
              onChange={(e) => setTagInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault();
                  addTag(tagInput);
                }
              }}
            />
          </div>

          {tags.length > 0 && (
            <div className="tag-chip-list">
              {tags.map((tag) => (
                <span key={tag} className="tag-chip">
                  #{tag}
                  <button type="button" onClick={() => removeTag(tag)} aria-label={`Remove ${tag}`}>
                    <X size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}

          {existingTags.length > 0 && (
            <div className="tag-suggestions">
              {existingTags
                .filter((t) => !tags.includes(t.name))
                .slice(0, 8)
                .map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    className="tag-suggestion-btn"
                    onClick={() => addTag(t.name)}
                  >
                    +{t.name}
                  </button>
                ))}
            </div>
          )}
        </div>

        <div className="editor-sidebar__section">
          <span className="field__label">Cover Image (max 5 MB)</span>
          {pendingCoverPreview ? (
            <div className="cover-preview-box">
              <div
                className="cover-preview-box__frame cover-preview-box__frame--draggable"
                onPointerDown={(e) => startCoverDrag(e, pendingCoverFrame)}
                onPointerMove={(e) =>
                  moveCoverDrag(e, ({ focalX, focalY }) =>
                    setPendingCoverFrame((prev) => ({ ...prev, focalX, focalY }))
                  )
                }
                onPointerUp={endCoverDrag}
                onPointerCancel={endCoverDrag}
              >
                <img
                  src={pendingCoverPreview}
                  alt="Pending cover preview"
                  style={getCoverImageStyle(pendingCoverFrame)}
                  draggable={false}
                />
                <span className="cover-preview-box__drag-hint">Drag to reposition</span>
              </div>

              <div className="cover-adjust-controls">
                <label className="cover-adjust-row">
                  <span>Horizontal</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={pendingCoverFrame.focalX}
                    onChange={(e) =>
                      setPendingCoverFrame((prev) => ({ ...prev, focalX: Number(e.target.value) }))
                    }
                  />
                  <em>{pendingCoverFrame.focalX}%</em>
                </label>
                <label className="cover-adjust-row">
                  <span>Vertical</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={pendingCoverFrame.focalY}
                    onChange={(e) =>
                      setPendingCoverFrame((prev) => ({ ...prev, focalY: Number(e.target.value) }))
                    }
                  />
                  <em>{pendingCoverFrame.focalY}%</em>
                </label>
                <label className="cover-adjust-row">
                  <span>Zoom</span>
                  <input
                    type="range"
                    min={100}
                    max={200}
                    step={5}
                    value={Math.round(pendingCoverFrame.zoom * 100)}
                    onChange={(e) =>
                      setPendingCoverFrame((prev) => ({
                        ...prev,
                        zoom: Number(e.target.value) / 100,
                      }))
                    }
                  />
                  <em>{pendingCoverFrame.zoom.toFixed(2)}×</em>
                </label>
                <button
                  type="button"
                  className="cover-adjust-reset"
                  onClick={() => setPendingCoverFrame({ focalX: 50, focalY: 50, zoom: 1 })}
                >
                  <RotateCcw size={12} /> Reset frame
                </button>
              </div>

              <span className="editor-pending-meta">
                Ready to upload ({((pendingCoverFile?.size ?? 0) / 1024 / 1024).toFixed(2)} MB ·
                compressed to ≤1200px)
              </span>
              <div className="cover-preview-box__actions">
                <button
                  type="button"
                  className="btn btn--primary btn--sm"
                  onClick={() => void handleConfirmCoverUpload()}
                  disabled={uploadingCover}
                >
                  {uploadingCover ? <Loader2 size={14} className="spin" /> : 'Confirm Upload'}
                </button>
                <button
                  type="button"
                  className="btn btn--light btn--sm"
                  onClick={handleCancelPendingCover}
                  disabled={uploadingCover}
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : coverImage ? (
            <div className="cover-preview-box">
              <div
                className={`cover-preview-box__frame${adjustingCover ? ' cover-preview-box__frame--draggable' : ''}`}
                onPointerDown={
                  adjustingCover
                    ? (e) =>
                        startCoverDrag(e, {
                          focalX: coverImage.focalX ?? 50,
                          focalY: coverImage.focalY ?? 50,
                        })
                    : undefined
                }
                onPointerMove={
                  adjustingCover
                    ? (e) => moveCoverDrag(e, (next) => updateUploadedCoverFrame(next))
                    : undefined
                }
                onPointerUp={adjustingCover ? endCoverDrag : undefined}
                onPointerCancel={adjustingCover ? endCoverDrag : undefined}
              >
                <AuthenticatedImage asset={coverImage} alt="Cover preview" />
                {adjustingCover && (
                  <span className="cover-preview-box__drag-hint">Drag to reposition</span>
                )}
              </div>

              {adjustingCover && (
                <div className="cover-adjust-controls">
                  <label className="cover-adjust-row">
                    <span>Horizontal</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={coverImage.focalX ?? 50}
                      onChange={(e) =>
                        updateUploadedCoverFrame({ focalX: Number(e.target.value) })
                      }
                    />
                    <em>{coverImage.focalX ?? 50}%</em>
                  </label>
                  <label className="cover-adjust-row">
                    <span>Vertical</span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={coverImage.focalY ?? 50}
                      onChange={(e) =>
                        updateUploadedCoverFrame({ focalY: Number(e.target.value) })
                      }
                    />
                    <em>{coverImage.focalY ?? 50}%</em>
                  </label>
                  <label className="cover-adjust-row">
                    <span>Zoom</span>
                    <input
                      type="range"
                      min={100}
                      max={200}
                      step={5}
                      value={Math.round((coverImage.zoom ?? 1) * 100)}
                      onChange={(e) =>
                        updateUploadedCoverFrame({ zoom: Number(e.target.value) / 100 })
                      }
                    />
                    <em>{(coverImage.zoom ?? 1).toFixed(2)}×</em>
                  </label>
                  <button
                    type="button"
                    className="cover-adjust-reset"
                    onClick={() => updateUploadedCoverFrame({ focalX: 50, focalY: 50, zoom: 1 })}
                  >
                    <RotateCcw size={12} /> Reset frame
                  </button>
                </div>
              )}

              {visibility === 'public' && isAuthenticatedMedia(coverImage) && (
                <div className="editor-error" style={{ marginBottom: 0, fontSize: '0.76rem' }}>
                  Cover ini masih berstatus Private (tidak muncul di HP/Guest). Klik{' '}
                  <strong>Update / Publish</strong> untuk otomatis menjadikannya Public.
                </div>
              )}

              <div className="cover-preview-box__actions">
                <button
                  type="button"
                  className={`btn btn--light btn--sm${adjustingCover ? ' cover-adjust-btn--active' : ''}`}
                  onClick={() => {
                    if (adjustingCover && entryId && isFirebaseConfigured) {
                      void persistToFirestore({ coverImage });
                    }
                    setAdjustingCover((prev) => !prev);
                  }}
                >
                  <SlidersHorizontal size={13} />
                  {adjustingCover ? 'Done' : 'Adjust'}
                </button>
                <label className="btn btn--light btn--sm">
                  Replace
                  <input
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={handleCoverSelect}
                    disabled={uploadingCover}
                  />
                </label>
                <button
                  type="button"
                  className="btn btn--light btn--sm"
                  onClick={() => {
                    setAdjustingCover(false);
                    void handleRemoveCover();
                  }}
                >
                  Remove
                </button>
              </div>
            </div>
          ) : (
            <label className="cover-dropzone">
              <ImagePlus size={18} />
              <span>Choose cover photo (preview before upload)</span>
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={handleCoverSelect}
                disabled={uploadingCover}
              />
            </label>
          )}
        </div>

        <div className="editor-sidebar__actions">
          <button
            type="button"
            className="btn btn--primary"
            style={{ width: '100%' }}
            disabled={submitting || !isFirebaseConfigured}
            onClick={() => void handleExplicitSave('published')}
          >
            <Send size={15} />
            {status === 'published' ? 'Update Published Entry' : 'Publish Entry'}
          </button>

          <button
            type="button"
            className="btn btn--light"
            style={{ width: '100%' }}
            disabled={submitting || !isFirebaseConfigured}
            onClick={() => void handleExplicitSave('draft')}
          >
            Save as Draft
          </button>

          {entryId && (
            <button
              type="button"
              className="btn btn--light editor-trash-btn"
              style={{ width: '100%' }}
              disabled={submitting}
              onClick={() => void handleMoveToTrash()}
            >
              <Trash2 size={14} /> Move to Trash
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
