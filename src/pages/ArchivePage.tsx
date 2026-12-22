import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import Fuse from 'fuse.js';
import { ArrowRight, Lock, PenLine, Search, X } from 'lucide-react';
import { AuthenticatedImage } from '@/components/AuthenticatedImage';
import { Layout } from '@/components/Layout';
import { useAuth } from '@/context/AuthContext';
import { useChapters, useSiteSettings } from '@/hooks/useSiteSettings';
import { isFirebaseConfigured } from '@/lib/firebase';
import { listEntryPreviews, listOwnerEntries } from '@/services/entries';
import {
  DEFAULT_SITE_SETTINGS,
  type EntryPreview,
  type EntryStatus,
  type EntryVisibility,
  type JournalEntry,
  type MediaAsset,
  type MoodKey,
} from '@/types/journal';
import { formatStoryDate, getMoodMeta } from '@/utils/text';

interface ArchiveItem {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  coverUrl: string | null;
  coverAsset?: MediaAsset | null;
  chapterId: string | null;
  chapterName: string | null;
  tags: string[];
  mood: MoodKey | null;
  storyDate: string;
  storyYear: number;
  visibility: EntryVisibility;
  status: EntryStatus;
  readingTimeMinutes: number;
}

function previewToArchiveItem(p: EntryPreview): ArchiveItem {
  return {
    id: p.entryId,
    title: p.title,
    slug: p.slug,
    excerpt: p.visibility === 'public' ? p.excerpt : null,
    coverUrl: p.visibility === 'public' ? (p.coverImage?.secureUrl ?? null) : null,
    coverAsset: null,
    chapterId: p.chapterId,
    chapterName: p.chapterName,
    tags: p.tags,
    mood: p.mood,
    storyDate: p.storyDate,
    storyYear: p.storyYear,
    visibility: p.visibility,
    status: 'published',
    readingTimeMinutes: p.readingTimeMinutes,
  };
}

function entryToArchiveItem(e: JournalEntry): ArchiveItem {
  return {
    id: e.id,
    title: e.title,
    slug: e.slug,
    excerpt: e.excerpt || null,
    coverUrl: e.coverImage?.secureUrl ?? null,
    coverAsset: e.coverImage ?? null,
    chapterId: e.chapterId,
    chapterName: e.chapterName,
    tags: e.tags,
    mood: e.mood,
    storyDate: e.storyDate,
    storyYear: Number(e.storyDate.slice(0, 4)) || new Date().getFullYear(),
    visibility: e.visibility,
    status: e.status,
    readingTimeMinutes: e.readingTimeMinutes,
  };
}

export function ArchivePage() {
  const { isOwner } = useAuth();
  const { data: chapters = [] } = useChapters();
  const { data: settings = DEFAULT_SITE_SETTINGS } = useSiteSettings();

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedYear, setSelectedYear] = useState<string>('all');
  const [selectedChapter, setSelectedChapter] = useState<string>('all');
  const [selectedTag, setSelectedTag] = useState<string>('all');
  const [selectedMood, setSelectedMood] = useState<string>('all');
  const [ownerFilter, setOwnerFilter] = useState<'all' | 'public' | 'private' | 'draft'>('all');

  const { data: items = [], isLoading, error } = useQuery<ArchiveItem[]>({
    queryKey: ['archive', isOwner ? 'owner' : 'guest'],
    queryFn: async () => {
      if (!isFirebaseConfigured) return [];
      if (isOwner) {
        const entries = await listOwnerEntries();
        return entries.map(entryToArchiveItem);
      }
      const previews = await listEntryPreviews();
      return previews.map(previewToArchiveItem);
    },
  });

  const availableYears = useMemo(() => {
    const years = new Set<number>();
    items.forEach((item) => {
      if (item.storyYear > 1900) years.add(item.storyYear);
    });
    return Array.from(years).sort((a, b) => b - a);
  }, [items]);

  // Chapters actually available (deduplicated, non-empty names only)
  const availableChapters = useMemo(() => {
    const byId = new Map<string, string>();
    chapters.forEach((ch) => {
      const name = ch.name.trim();
      if (ch.id && name && !byId.has(ch.id)) {
        byId.set(ch.id, name);
      }
    });
    items.forEach((item) => {
      const name = item.chapterName?.trim() ?? '';
      if (item.chapterId && name && !byId.has(item.chapterId)) {
        byId.set(item.chapterId, name);
      }
    });
    return Array.from(byId.entries())
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [chapters, items]);

  // Tags strictly taken from tags already used on entries (deduplicated, non-empty)
  const availableTags = useMemo(() => {
    const seen = new Map<string, string>();
    items.forEach((item) => {
      item.tags.forEach((raw) => {
        const clean = raw.trim();
        const key = clean.toLowerCase();
        if (clean && !seen.has(key)) {
          seen.set(key, clean);
        }
      });
    });
    return Array.from(seen.values()).sort((a, b) => a.localeCompare(b));
  }, [items]);

  // Moods strictly taken from moods present on entries (no hardcoded list)
  const availableMoods = useMemo(() => {
    const seen = new Set<MoodKey>();
    items.forEach((item) => {
      if (item.mood) seen.add(item.mood);
    });
    return Array.from(seen)
      .map((key) => ({
        key,
        label: getMoodMeta(key)?.label ?? key,
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [items]);

  const fuse = useMemo(
    () =>
      new Fuse(items, {
        keys: [
          { name: 'title', weight: 0.5 },
          { name: 'excerpt', weight: 0.25 },
          { name: 'tags', weight: 0.15 },
          { name: 'chapterName', weight: 0.1 },
        ],
        threshold: 0.35,
        ignoreLocation: true,
      }),
    [items]
  );

  const filteredItems = useMemo(() => {
    const base = searchTerm.trim()
      ? fuse.search(searchTerm.trim()).map((r) => r.item)
      : items;

    return base.filter((item) => {
      if (selectedYear !== 'all' && String(item.storyYear) !== selectedYear) return false;
      if (selectedChapter !== 'all' && item.chapterId !== selectedChapter) return false;
      if (
        selectedTag !== 'all' &&
        !item.tags.some((t) => t.trim().toLowerCase() === selectedTag.toLowerCase())
      ) {
        return false;
      }
      if (selectedMood !== 'all' && item.mood !== selectedMood) return false;
      if (isOwner) {
        if (ownerFilter === 'draft' && item.status !== 'draft') return false;
        if (ownerFilter === 'public' && (item.visibility !== 'public' || item.status !== 'published'))
          return false;
        if (ownerFilter === 'private' && item.visibility !== 'private') return false;
      }
      return true;
    });
  }, [
    items,
    fuse,
    searchTerm,
    selectedYear,
    selectedChapter,
    selectedTag,
    selectedMood,
    isOwner,
    ownerFilter,
  ]);

  const hasActiveFilter =
    Boolean(searchTerm.trim()) ||
    selectedYear !== 'all' ||
    selectedChapter !== 'all' ||
    selectedTag !== 'all' ||
    selectedMood !== 'all' ||
    ownerFilter !== 'all';

  const resetFilters = () => {
    setSearchTerm('');
    setSelectedYear('all');
    setSelectedChapter('all');
    setSelectedTag('all');
    setSelectedMood('all');
    setOwnerFilter('all');
  };

  const leadItem = filteredItems[0] ?? null;
  const remainingItems = filteredItems.slice(1);

  return (
    <Layout tone="navy">
      <div className="archive-atmosphere">
        <div className="archive-atmosphere__grain" aria-hidden="true" />

        <main className="page-content archive-stage">
          {/* Clean Editorial Header */}
          <section className="archive-head">
            <div className="archive-head__title-col">
              <h1 className="serif-title archive-display">Archive</h1>
              <p className="archive-lead-note">
                Notes, stories, and quiet days kept in order.
              </p>
            </div>

            <div className="archive-head__search-col">
              <div className="archive-search-wrap">
                <Search size={15} className="archive-search__icon" />
                <input
                  type="search"
                  className="archive-search__input"
                  placeholder="Search stories…"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  aria-label="Search journal entries"
                />
              </div>

              {isOwner && (
                <Link to="/write" className="btn btn--primary btn--sm">
                  <PenLine size={14} /> Write
                </Link>
              )}
            </div>
          </section>

          {!isFirebaseConfigured && (
            <div className="config-banner">
              <div>
                <strong>Firebase is not configured yet.</strong> Copy <code>.env.example</code> to{' '}
                <code>.env.local</code> and add your Firebase credentials and{' '}
                <code>VITE_OWNER_UID</code> to load live entries from Firestore.
              </div>
            </div>
          )}

          {/* Restrained Inline Filter Bar (no translucent box) */}
          <section className="archive-controls" aria-label="Archive filters">
            <div className="archive-year-pills">
              <button
                type="button"
                className={`filter-pill${selectedYear === 'all' ? ' filter-pill--active' : ''}`}
                onClick={() => setSelectedYear('all')}
              >
                All
              </button>
              {availableYears.map((year) => (
                <button
                  key={year}
                  type="button"
                  className={`filter-pill${selectedYear === String(year) ? ' filter-pill--active' : ''}`}
                  onClick={() => setSelectedYear(String(year))}
                >
                  {year}
                </button>
              ))}
            </div>

            <div className="archive-select-row">
              <select
                className="archive-select"
                value={selectedChapter}
                onChange={(e) => setSelectedChapter(e.target.value)}
                aria-label="Filter by chapter"
                disabled={availableChapters.length === 0}
              >
                <option value="all">All Chapters</option>
                {availableChapters.map((ch) => (
                  <option key={ch.id} value={ch.id}>
                    {ch.name}
                  </option>
                ))}
              </select>

              <select
                className="archive-select"
                value={selectedTag}
                onChange={(e) => setSelectedTag(e.target.value)}
                aria-label="Filter by tag"
                disabled={availableTags.length === 0}
              >
                <option value="all">All Tags</option>
                {availableTags.map((tag) => (
                  <option key={tag} value={tag}>
                    #{tag}
                  </option>
                ))}
              </select>

              <select
                className="archive-select"
                value={selectedMood}
                onChange={(e) => setSelectedMood(e.target.value)}
                aria-label="Filter by mood"
                disabled={availableMoods.length === 0}
              >
                <option value="all">All Moods</option>
                {availableMoods.map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label}
                  </option>
                ))}
              </select>

              {isOwner && (
                <select
                  className="archive-select"
                  value={ownerFilter}
                  onChange={(e) =>
                    setOwnerFilter(e.target.value as 'all' | 'public' | 'private' | 'draft')
                  }
                  aria-label="Filter by status"
                >
                  <option value="all">All Status</option>
                  <option value="public">Public</option>
                  <option value="private">Private</option>
                  <option value="draft">Drafts</option>
                </select>
              )}

              {hasActiveFilter && (
                <button type="button" className="archive-reset-btn" onClick={resetFilters}>
                  <X size={13} /> Clear
                </button>
              )}
            </div>
          </section>

          {isLoading ? (
            <div className="archive-empty-note">
              <p>Loading…</p>
            </div>
          ) : error ? (
            <div className="archive-empty-note">
              <p>Unable to load entries right now. Check your Firebase rules and connection.</p>
            </div>
          ) : filteredItems.length === 0 ? (
            <section className="archive-empty-note" aria-label="Empty archive">
              <h2 className="serif-title archive-empty-note__title">
                {hasActiveFilter ? 'Nothing matches that filter.' : 'Nothing published here yet.'}
              </h2>
              <p className="archive-empty-note__body">
                {hasActiveFilter
                  ? 'Try clearing a filter or searching with another word.'
                  : 'Stories and private memories will appear here as they are written.'}
              </p>

              <div className="archive-empty-note__action">
                {hasActiveFilter ? (
                  <button type="button" className="btn btn--primary btn--sm" onClick={resetFilters}>
                    Clear filters
                  </button>
                ) : isOwner ? (
                  <Link to="/write" className="btn btn--primary btn--sm">
                    <PenLine size={14} /> Write first entry
                  </Link>
                ) : (
                  <Link to="/" className="archive-read-link">
                    Back to cover <ArrowRight size={15} />
                  </Link>
                )}
              </div>
            </section>
          ) : (
            <div className="archive-editorial">
              {leadItem && (
                <ArchiveFeatureRow
                  item={leadItem}
                  isOwner={isOwner}
                  showMood={settings.appearance.showMoodInArchive}
                />
              )}

              {remainingItems.length > 0 && (
                <div className="archive-stream">
                  {remainingItems.map((item, idx) => (
                    <ArchiveStreamRow
                      key={item.id}
                      item={item}
                      isOwner={isOwner}
                      showMood={settings.appearance.showMoodInArchive}
                      variant={idx % 3 === 1 ? 'offset' : 'standard'}
                    />
                  ))}
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </Layout>
  );
}

function ArchiveFeatureRow({
  item,
  isOwner,
  showMood,
}: {
  item: ArchiveItem;
  isOwner: boolean;
  showMood: boolean;
}) {
  const isLockedForGuest = item.visibility === 'private' && !isOwner;
  const moodMeta = showMood ? getMoodMeta(item.mood) : null;

  return (
    <article className={`archive-lead${isLockedForGuest ? ' archive-lead--private' : ''}`}>
      <div className="archive-lead__media">
        {!isLockedForGuest && (item.coverAsset || item.coverUrl) ? (
          <AuthenticatedImage
            asset={item.coverAsset}
            src={item.coverUrl ?? undefined}
            alt={item.title}
            className="archive-lead__img"
          />
        ) : (
          <div className="archive-media-placeholder">
            {isLockedForGuest ? (
              <div className="archive-private-plate">
                <Lock size={18} />
                <span>Private</span>
              </div>
            ) : (
              <span>{formatStoryDate(item.storyDate)}</span>
            )}
          </div>
        )}
      </div>

      <div className="archive-lead__body">
        <div className="archive-meta-row">
          <time className="archive-date">{formatStoryDate(item.storyDate)}</time>
          <span className={`badge badge--${item.visibility}`}>
            {item.visibility === 'private' && <Lock size={11} />}
            {item.visibility === 'public' ? 'Public' : 'Private'}
          </span>
          {item.status === 'draft' && <span className="badge badge--draft">Draft</span>}
          {item.chapterName && <span className="archive-meta-dot">{item.chapterName}</span>}
          {moodMeta && <span className="archive-meta-dot">{moodMeta.label}</span>}
        </div>

        <h2 className="serif-title archive-lead__title">
          {isLockedForGuest ? (
            <span>{item.title}</span>
          ) : (
            <Link to={`/entry/${item.slug}`}>{item.title}</Link>
          )}
        </h2>

        {isLockedForGuest ? (
          <p className="archive-private-note">
            Kept private — readable only by the journal owner.
          </p>
        ) : (
          item.excerpt && <p className="archive-lead__excerpt">{item.excerpt}</p>
        )}

        <div className="archive-lead__footer">
          {!isLockedForGuest ? (
            <Link to={`/entry/${item.slug}`} className="archive-read-link">
              Read story <ArrowRight size={15} />
            </Link>
          ) : (
            <span className="archive-locked-label">
              <Lock size={13} /> Content hidden
            </span>
          )}

          {isOwner && (
            <Link to={`/edit/${item.id}`} className="archive-edit-link">
              <PenLine size={13} /> Edit
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}

function ArchiveStreamRow({
  item,
  isOwner,
  showMood,
  variant,
}: {
  item: ArchiveItem;
  isOwner: boolean;
  showMood: boolean;
  variant: 'standard' | 'offset';
}) {
  const isLockedForGuest = item.visibility === 'private' && !isOwner;
  const moodMeta = showMood ? getMoodMeta(item.mood) : null;

  return (
    <article
      className={`archive-row archive-row--${variant}${isLockedForGuest ? ' archive-row--private' : ''}`}
    >
      <div className="archive-row__date-col">
        <time className="archive-date">{formatStoryDate(item.storyDate)}</time>
        <div className="archive-row__badges">
          <span className={`badge badge--${item.visibility}`}>
            {item.visibility === 'private' && <Lock size={11} />}
            {item.visibility === 'public' ? 'Public' : 'Private'}
          </span>
          {item.status === 'draft' && <span className="badge badge--draft">Draft</span>}
        </div>
        {item.chapterName && <span className="archive-row__chapter">{item.chapterName}</span>}
        {moodMeta && <span className="archive-row__mood">{moodMeta.label}</span>}
      </div>

      <div className="archive-row__content-col">
        <h3 className="serif-title archive-row__title">
          {isLockedForGuest ? (
            <span>{item.title}</span>
          ) : (
            <Link to={`/entry/${item.slug}`}>{item.title}</Link>
          )}
        </h3>

        {isLockedForGuest ? (
          <p className="archive-private-note">Private — only visible to Olivia.</p>
        ) : (
          item.excerpt && <p className="archive-row__excerpt">{item.excerpt}</p>
        )}

        <div className="archive-row__actions">
          {!isLockedForGuest && (
            <Link to={`/entry/${item.slug}`} className="archive-read-link">
              Read <ArrowRight size={14} />
            </Link>
          )}
          {!isLockedForGuest && item.tags.length > 0 && (
            <div className="archive-row__tags">
              {item.tags.slice(0, 3).map((tag) => (
                <span key={tag} className="archive-tag">
                  #{tag}
                </span>
              ))}
            </div>
          )}
          {isOwner && (
            <Link to={`/edit/${item.id}`} className="archive-edit-link">
              <PenLine size={13} /> Edit
            </Link>
          )}
        </div>
      </div>

      {!isLockedForGuest && (item.coverAsset || item.coverUrl) && (
        <div className="archive-row__thumb">
          <AuthenticatedImage
            asset={item.coverAsset}
            src={item.coverUrl ?? undefined}
            alt={item.title}
            className="archive-row__img"
          />
        </div>
      )}
    </article>
  );
}
