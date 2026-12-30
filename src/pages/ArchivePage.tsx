import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import Fuse from 'fuse.js';
import { ArrowRight, Lock, PenLine, Search, X } from 'lucide-react';
import { AuthenticatedImage } from '@/components/AuthenticatedImage';
import { Layout } from '@/components/Layout';
import { useAuth } from '@/context/AuthContext';
import { useChapters, useSiteSettings } from '@/hooks/useSiteSettings';
import { isFirebaseConfigured } from '@/lib/firebase';
import { previewOptions } from '@/hooks/usePreviews';
import { listOwnerEntries } from '@/services/entries';
import {
  DEFAULT_SITE_SETTINGS,
  type EntryPreview,
  type EntryStatus,
  type EntryVisibility,
  type JournalEntry,
  type MediaAsset,
  type MoodKey,
  type PreviewMediaAsset,
} from '@/types/journal';
import { formatStoryDate, getMoodMeta } from '@/utils/text';

interface ArchiveItem {
  id: string;
  title: string;
  slug: string;
  excerpt: string | null;
  coverUrl: string | null;
  coverAsset?: MediaAsset | PreviewMediaAsset | null;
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
    coverAsset: p.visibility === 'public' ? (p.coverImage ?? null) : null,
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

  const { hash, key } = useLocation();
  useEffect(() => {
    if (hash === '#search') document.getElementById('search')?.focus();
  }, [hash, key]);

  const guestQuery = useQuery({
    ...previewOptions,
    enabled: !isOwner,
    select: previews => previews.map(previewToArchiveItem),
  });
  const ownerQuery = useQuery({
    queryKey: ['archive', 'owner'],
    enabled: isOwner && isFirebaseConfigured,
    queryFn: listOwnerEntries,
    select: entries => entries.map(entryToArchiveItem),
  });
  const { data: items = [], isLoading, error } = isOwner ? ownerQuery : guestQuery;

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

  const months = new Map<string, ArchiveItem[]>();
  for (const item of filteredItems) {
    const month = item.storyDate.slice(0, 7);
    if (!months.has(month)) months.set(month, []);
    months.get(month)?.push(item);
  }

  return (
    <Layout tone="navy">
      <div className="archive-atmosphere">
        <div className="archive-atmosphere__grain" aria-hidden="true" />

        <main className="page-content archive-stage">
          <section className="archive-head">
            <h1 className="serif-title archive-display">The <em>Archive</em></h1>
            <img src="/assets/records.webp" alt="" />
          </section>

          {!isFirebaseConfigured && (
            <div className="config-banner">
              <div>
                <strong>Firebase is not configured yet.</strong> Copy <code>.env.example</code> to{' '}
                <code>.env.local</code> and add your Firebase credentials to load live entries from Firestore.
              </div>
            </div>
          )}

          <section className="archive-controls" aria-label="Archive filters">
            <label className="archive-search-wrap">
              <Search size={19} />
              <input id="search" type="search" placeholder="Search stories…" value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)} aria-label="Search journal entries" />
            </label>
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
              {Array.from(months, ([month, entries]) => (
                <section className="month" key={month}>
                  <h2>{new Date(month + '-01T00:00:00').toLocaleString('en-US', { month: 'long' })} <em>{month.slice(0, 4)}</em></h2>
                  {entries.map(item => (
                    <StoryRow key={item.id} item={item} isOwner={isOwner}
                      showMood={settings.appearance.showMoodInArchive} />
                  ))}
                </section>
              ))}
            </div>
          )}
        </main>
      </div>
    </Layout>
  );
}

function StoryRow({ item, isOwner, showMood }: {
  item: ArchiveItem;
  isOwner: boolean;
  showMood: boolean;
}) {
  const locked = item.visibility === 'private' && !isOwner;
  const mood = showMood ? getMoodMeta(item.mood)?.label : null;
  return (
    <article className="story-row">
      <time dateTime={item.storyDate}>{formatStoryDate(item.storyDate)}</time>
      <div className="row-title">
        <h3>{locked ? item.title :
          <Link to={item.status === 'draft' ? '/edit/' + item.id : '/entry/' + item.slug}>
            {item.title || 'Untitled entry'}
          </Link>}
        </h3>
        {item.visibility === 'private' && <small><Lock size={12} /> Private</small>}
        {item.status === 'draft' && <small>Draft</small>}
        {!locked && item.excerpt && <p>{item.excerpt}</p>}
      </div>
      <div className="row-notes">
        {item.chapterName}
        {mood && <small>{mood}</small>}
      </div>
      {!locked && (item.coverAsset || item.coverUrl) && (
        <span className="row-image">
          <AuthenticatedImage asset={item.coverAsset} src={item.coverUrl ?? undefined} alt="" />
        </span>
      )}
      {isOwner && <Link to={'/edit/' + item.id} className="row-edit" aria-label={'Edit ' + item.title}><PenLine size={17}/></Link>}
      {!locked && <ArrowRight className="row-arrow" aria-hidden="true" />}
    </article>
  );
}
