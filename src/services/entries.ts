import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { requireDb } from '@/lib/firebase';
import { deleteMediaAsset } from '@/services/media';
import type {
  EntryDraftInput,
  EntryPreview,
  JournalEntry,
  PreviewMediaAsset,
} from '@/types/journal';
import { countWords, estimateReadingTime, extractExcerpt, slugify, todayIsoDate } from '@/utils/text';

const ENTRIES_COLLECTION = 'entries';
const PREVIEWS_COLLECTION = 'entryPreviews';

function toIsoString(value: unknown): string {
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'string') return value;
  return '';
}

function mapEntryDoc(id: string, data: Record<string, unknown>): JournalEntry {
  return {
    id,
    title: String(data.title ?? ''),
    slug: String(data.slug ?? id),
    excerpt: String(data.excerpt ?? ''),
    content: String(data.content ?? ''),
    coverImage: (data.coverImage as JournalEntry['coverImage']) ?? null,
    attachments: Array.isArray(data.attachments)
      ? (data.attachments as JournalEntry['attachments'])
      : [],
    chapterId: (data.chapterId as string | null) ?? null,
    chapterName: (data.chapterName as string | null) ?? null,
    tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
    mood: (data.mood as JournalEntry['mood']) ?? null,
    storyDate: String(data.storyDate ?? todayIsoDate()),
    writingHour: typeof data.writingHour === 'number' ? data.writingHour : new Date().getHours(),
    wordCount: typeof data.wordCount === 'number' ? data.wordCount : 0,
    readingTimeMinutes: typeof data.readingTimeMinutes === 'number' ? data.readingTimeMinutes : 1,
    status: data.status === 'published' ? 'published' : 'draft',
    visibility: data.visibility === 'public' ? 'public' : 'private',
    isDeleted: Boolean(data.isDeleted),
    deletedAt: data.deletedAt ? toIsoString(data.deletedAt) : null,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
    publishedAt: data.publishedAt ? toIsoString(data.publishedAt) : null,
  };
}

function sanitizePreviewCover(
  cover: JournalEntry['coverImage'],
  visibility: JournalEntry['visibility']
): PreviewMediaAsset | null {
  // Strict privacy rule: Private photos NEVER appear in public entryPreviews
  if (visibility !== 'public') return null;
  if (!cover?.secureUrl) return null;
  if (
    cover.deliveryType === 'authenticated' ||
    cover.scope === 'entry-cover-private' ||
    cover.publicId?.startsWith('owlleeve/private-')
  ) {
    return null;
  }
  const base: PreviewMediaAsset = {
    provider: 'cloudinary',
    secureUrl: cover.secureUrl,
    resourceType: 'image',
    scope: 'entry-cover',
  };
  if (cover.alt) base.alt = cover.alt;
  if (typeof cover.focalX === 'number') base.focalX = cover.focalX;
  if (typeof cover.focalY === 'number') base.focalY = cover.focalY;
  if (typeof cover.zoom === 'number') base.zoom = cover.zoom;
  return base;
}

function mapPreviewDoc(id: string, data: Record<string, unknown>): EntryPreview {
  const visibility = data.visibility === 'public' ? 'public' : 'private';
  return {
    entryId: String(data.entryId ?? id),
    title: String(data.title ?? ''),
    slug: String(data.slug ?? id),
    excerpt: visibility === 'public' ? (data.excerpt ? String(data.excerpt) : null) : null,
    coverImage:
      visibility === 'public' ? ((data.coverImage as EntryPreview['coverImage']) ?? null) : null,
    chapterId: (data.chapterId as string | null) ?? null,
    chapterName: (data.chapterName as string | null) ?? null,
    tags: visibility === 'public' && Array.isArray(data.tags) ? data.tags.map(String) : [],
    mood: (data.mood as EntryPreview['mood']) ?? null,
    storyDate: String(data.storyDate ?? ''),
    storyYear:
      typeof data.storyYear === 'number'
        ? data.storyYear
        : Number(String(data.storyDate ?? '').slice(0, 4)) || new Date().getFullYear(),
    visibility,
    status: 'published',
    readingTimeMinutes: typeof data.readingTimeMinutes === 'number' ? data.readingTimeMinutes : 1,
    updatedAt: toIsoString(data.updatedAt),
  };
}

export function createNewEntryId(): string {
  const db = requireDb();
  return doc(collection(db, ENTRIES_COLLECTION)).id;
}

/**
 * Fetches published entry previews for Archive (safe for both Guests and Owner).
 * Private previews NEVER contain content or excerpt.
 */
export async function listEntryPreviews(): Promise<EntryPreview[]> {
  const db = requireDb();
  const q = query(collection(db, PREVIEWS_COLLECTION), orderBy('storyDate', 'desc'));
  const snap = await getDocs(q);
  return snap.docs.map((d) => mapPreviewDoc(d.id, d.data()));
}

/**
 * Fetches all non-deleted entries for Owner (includes drafts & private entries).
 */
export async function listOwnerEntries(): Promise<JournalEntry[]> {
  const db = requireDb();
  const q = query(
    collection(db, ENTRIES_COLLECTION),
    where('isDeleted', '==', false),
    orderBy('storyDate', 'desc')
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => mapEntryDoc(d.id, d.data()));
}

/**
 * Fetches all trashed entries for Owner.
 */
export async function listTrashedEntries(): Promise<JournalEntry[]> {
  const db = requireDb();
  const q = query(
    collection(db, ENTRIES_COLLECTION),
    where('isDeleted', '==', true),
    orderBy('deletedAt', 'desc')
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => mapEntryDoc(d.id, d.data()));
}

/**
 * Fetches all entries (active + trashed) for full Owner export.
 */
export async function listAllEntriesForExport(): Promise<JournalEntry[]> {
  const db = requireDb();
  const q = query(collection(db, ENTRIES_COLLECTION), orderBy('storyDate', 'desc'));
  const snap = await getDocs(q);
  return snap.docs.map((d) => mapEntryDoc(d.id, d.data()));
}

export async function getEntryById(entryId: string): Promise<JournalEntry | null> {
  const db = requireDb();
  const snap = await getDoc(doc(db, ENTRIES_COLLECTION, entryId));
  if (!snap.exists()) return null;
  return mapEntryDoc(snap.id, snap.data());
}

/**
 * Fetches a single entry by slug.
 * - For Guests: queries `entryPreviews` first to detect private entries cleanly,
 *   and queries `entries` ONLY with `status == 'published'`, `visibility == 'public'`, `isDeleted == false`
 *   (matching Firestore Security Rules).
 * - For Owner: can read any non-deleted entry by slug (including private & draft).
 */
export async function getEntryBySlug(
  slug: string,
  isOwner: boolean
): Promise<
  | { kind: 'entry'; entry: JournalEntry }
  | { kind: 'private-locked'; preview: EntryPreview }
  | { kind: 'not-found' }
> {
  const db = requireDb();

  if (isOwner) {
    const ownerQuery = query(
      collection(db, ENTRIES_COLLECTION),
      where('slug', '==', slug),
      where('isDeleted', '==', false),
      limit(1)
    );
    const snap = await getDocs(ownerQuery);
    if (!snap.empty) {
      return { kind: 'entry', entry: mapEntryDoc(snap.docs[0].id, snap.docs[0].data()) };
    }
    return { kind: 'not-found' };
  }

  // Guest path: check public published entry first (rules-enforced)
  const publicQuery = query(
    collection(db, ENTRIES_COLLECTION),
    where('slug', '==', slug),
    where('status', '==', 'published'),
    where('visibility', '==', 'public'),
    where('isDeleted', '==', false),
    limit(1)
  );
  const publicSnap = await getDocs(publicQuery);
  if (!publicSnap.empty) {
    return {
      kind: 'entry',
      entry: mapEntryDoc(publicSnap.docs[0].id, publicSnap.docs[0].data()),
    };
  }

  // Check if it's a published private entry in entryPreviews so we show the Private gate
  const previewQuery = query(
    collection(db, PREVIEWS_COLLECTION),
    where('slug', '==', slug),
    limit(1)
  );
  const previewSnap = await getDocs(previewQuery);
  if (!previewSnap.empty) {
    const preview = mapPreviewDoc(previewSnap.docs[0].id, previewSnap.docs[0].data());
    if (preview.visibility === 'private') {
      return { kind: 'private-locked', preview };
    }
  }

  return { kind: 'not-found' };
}

/**
 * Ensures a unique slug when saving a new entry or changing title/slug.
 */
async function resolveUniqueSlug(baseSlug: string, currentEntryId: string): Promise<string> {
  const db = requireDb();
  const normalized = slugify(baseSlug);
  const q = query(collection(db, ENTRIES_COLLECTION), where('slug', '==', normalized), limit(2));
  const snap = await getDocs(q);
  const conflict = snap.docs.find((d) => d.id !== currentEntryId);
  if (!conflict) return normalized;
  return `${normalized}-${currentEntryId.slice(0, 5).toLowerCase()}`;
}

/**
 * Saves (creates or updates) an entry and atomically synchronizes `entryPreviews/{entryId}`:
 * - Published & non-deleted => upserts `entryPreviews/{entryId}` (with `excerpt: null` if private).
 * - Draft => deletes `entryPreviews/{entryId}` so drafts never leak to Guests.
 */
export async function saveEntry(input: EntryDraftInput): Promise<JournalEntry> {
  const db = requireDb();
  const entryId = input.id || createNewEntryId();
  const entryRef = doc(db, ENTRIES_COLLECTION, entryId);
  const previewRef = doc(db, PREVIEWS_COLLECTION, entryId);

  const existingSnap = await getDoc(entryRef);
  const isNew = !existingSnap.exists();
  const existingData = existingSnap.exists() ? existingSnap.data() : null;

  const trimmedTitle = input.title.trim() || 'Untitled Entry';
  const desiredSlug = input.slug?.trim() || slugify(trimmedTitle);
  const finalSlug =
    existingData && existingData.slug === desiredSlug
      ? desiredSlug
      : await resolveUniqueSlug(desiredSlug, entryId);

  const wordCount = countWords(input.content);
  const readingTimeMinutes = estimateReadingTime(wordCount);
  const computedExcerpt = input.excerpt.trim() || extractExcerpt(input.content);
  const storyDate = input.storyDate || todayIsoDate();
  const storyYear = Number(storyDate.slice(0, 4)) || new Date().getFullYear();
  const writingHour =
    typeof existingData?.writingHour === 'number'
      ? existingData.writingHour
      : input.writingHour ?? new Date().getHours();

  const batch = writeBatch(db);

  const entryPayload: Record<string, unknown> = {
    title: trimmedTitle,
    slug: finalSlug,
    excerpt: computedExcerpt,
    content: input.content,
    coverImage: input.coverImage ?? null,
    attachments: input.attachments ?? [],
    chapterId: input.chapterId ?? null,
    chapterName: input.chapterName ?? null,
    tags: input.tags,
    mood: input.mood ?? null,
    storyDate,
    writingHour,
    wordCount,
    readingTimeMinutes,
    status: input.status,
    visibility: input.visibility,
    isDeleted: false,
    deletedAt: null,
    updatedAt: serverTimestamp(),
  };

  if (isNew) {
    entryPayload.createdAt = serverTimestamp();
    entryPayload.publishedAt = input.status === 'published' ? serverTimestamp() : null;
  } else if (input.status === 'published' && !existingData?.publishedAt) {
    entryPayload.publishedAt = serverTimestamp();
  }

  batch.set(entryRef, entryPayload, { merge: true });

  if (input.status === 'published') {
    batch.set(previewRef, {
      entryId,
      title: trimmedTitle,
      slug: finalSlug,
      // Strict privacy boundary: private previews NEVER store excerpt, tags, coverImage, or content
      excerpt: input.visibility === 'public' ? computedExcerpt : null,
      coverImage: sanitizePreviewCover(input.coverImage, input.visibility),
      chapterId: input.chapterId ?? null,
      chapterName: input.chapterName ?? null,
      tags: input.visibility === 'public' ? input.tags : [],
      mood: input.mood ?? null,
      storyDate,
      storyYear,
      visibility: input.visibility,
      status: 'published',
      readingTimeMinutes,
      updatedAt: serverTimestamp(),
    });
  } else {
    // Drafts must not appear in entryPreviews
    batch.delete(previewRef);
  }

  await batch.commit();

  const nowIso = new Date().toISOString();
  return {
    id: entryId,
    title: trimmedTitle,
    slug: finalSlug,
    excerpt: computedExcerpt,
    content: input.content,
    coverImage: input.coverImage ?? null,
    attachments: input.attachments ?? [],
    chapterId: input.chapterId ?? null,
    chapterName: input.chapterName ?? null,
    tags: input.tags,
    mood: input.mood ?? null,
    storyDate,
    writingHour,
    wordCount,
    readingTimeMinutes,
    status: input.status,
    visibility: input.visibility,
    isDeleted: false,
    deletedAt: null,
    createdAt: existingData ? toIsoString(existingData.createdAt) : nowIso,
    updatedAt: nowIso,
    publishedAt:
      input.status === 'published'
        ? existingData?.publishedAt
          ? toIsoString(existingData.publishedAt)
          : nowIso
        : null,
  };
}

/**
 * Moves an entry to Trash and immediately removes its public/private preview from Archive.
 */
export async function moveEntryToTrash(entryId: string): Promise<void> {
  const db = requireDb();
  const batch = writeBatch(db);
  batch.update(doc(db, ENTRIES_COLLECTION, entryId), {
    isDeleted: true,
    deletedAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.delete(doc(db, PREVIEWS_COLLECTION, entryId));
  await batch.commit();
}

/**
 * Restores an entry from Trash and re-syncs `entryPreviews` if it is published.
 */
export async function restoreEntryFromTrash(entry: JournalEntry): Promise<void> {
  const db = requireDb();
  const batch = writeBatch(db);
  const entryRef = doc(db, ENTRIES_COLLECTION, entry.id);
  const previewRef = doc(db, PREVIEWS_COLLECTION, entry.id);

  batch.update(entryRef, {
    isDeleted: false,
    deletedAt: null,
    updatedAt: serverTimestamp(),
  });

  if (entry.status === 'published') {
    const storyYear = Number(entry.storyDate.slice(0, 4)) || new Date().getFullYear();
    batch.set(previewRef, {
      entryId: entry.id,
      title: entry.title,
      slug: entry.slug,
      excerpt: entry.visibility === 'public' ? entry.excerpt : null,
      coverImage: sanitizePreviewCover(entry.coverImage, entry.visibility),
      chapterId: entry.chapterId ?? null,
      chapterName: entry.chapterName ?? null,
      tags: entry.visibility === 'public' ? entry.tags : [],
      mood: entry.mood ?? null,
      storyDate: entry.storyDate,
      storyYear,
      visibility: entry.visibility,
      status: 'published',
      readingTimeMinutes: entry.readingTimeMinutes,
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
}

/**
 * Permanently deletes an entry and its preview from Firestore first, then cleans up
 * its Cloudinary cover image and inline attachments so a failed Firestore delete
 * never leaves broken image references in Trash.
 */
export async function permanentlyDeleteEntry(entry: JournalEntry): Promise<void> {
  const db = requireDb();

  const batch = writeBatch(db);
  batch.delete(doc(db, ENTRIES_COLLECTION, entry.id));
  batch.delete(doc(db, PREVIEWS_COLLECTION, entry.id));
  await batch.commit();

  const publicIdsToDelete: string[] = [];
  if (entry.coverImage?.publicId) {
    publicIdsToDelete.push(entry.coverImage.publicId);
  }
  for (const attachment of entry.attachments || []) {
    if (attachment.publicId) {
      publicIdsToDelete.push(attachment.publicId);
    }
  }
  await Promise.allSettled(publicIdsToDelete.map((pid) => deleteMediaAsset(pid)));
}
