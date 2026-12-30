import { useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { ArrowLeft, Calendar, Clock, Lock, PenLine } from 'lucide-react';
import { AuthenticatedImage } from '@/components/AuthenticatedImage';
import { Layout } from '@/components/Layout';
import { useAuth } from '@/context/AuthContext';
import { useSiteSettings } from '@/hooks/useSiteSettings';
import { isFirebaseConfigured } from '@/lib/firebase';
import { getEntryBySlug } from '@/services/entries';
import { DEFAULT_SITE_SETTINGS } from '@/types/journal';
import { formatLongDate, getMoodMeta } from '@/utils/text';

export function EntryDetailPage() {
  const { slug = '' } = useParams();
  const { isOwner, isLoading: authLoading } = useAuth();
  const { data: settings = DEFAULT_SITE_SETTINGS } = useSiteSettings();

  const { data: result, isLoading } = useQuery({
    queryKey: ['entry-detail', slug, isOwner],
    enabled: !authLoading && Boolean(slug) && isFirebaseConfigured,
    queryFn: () => getEntryBySlug(slug, isOwner),
  });

  if (authLoading || isLoading) {
    return (
      <Layout>
        <main className="page-content" style={{ textAlign: 'center', paddingTop: 140 }}>
          <p style={{ color: 'var(--ink-on-dark-muted)' }}>Opening story…</p>
        </main>
      </Layout>
    );
  }

  if (!isFirebaseConfigured || !result || result.kind === 'not-found') {
    return (
      <Layout>
        <main className="page-content entry-state">
          <h1 className="serif-title" style={{ fontSize: '2.2rem', marginBottom: 12 }}>
            Story not found
          </h1>
          <p style={{ color: 'var(--ink-on-dark-muted)', marginBottom: 28 }}>
            This entry may have been moved, kept as a draft, or removed from the archive.
          </p>
          <Link to="/archive" className="btn btn--glass">
            <ArrowLeft size={16} /> Back to Archive
          </Link>
        </main>
      </Layout>
    );
  }

  if (result.kind === 'private-locked') {
    const { preview } = result;
    return (
      <Layout>
        <main className="private-gate">
          <div className="private-gate__panel">
            <img
              src="/eyes.svg"
              alt="Owlleeve"
              width={56}
              height={56}
              className="private-gate__owl"
            />
            <div className="private-gate__lock">
              <Lock size={22} />
            </div>
            <p className="private-gate__title-preview serif-title">{preview.title}</p>
            <h1 className="private-gate__heading">This entry is private</h1>
            <p className="private-gate__copy">
              This story and its photos are private and can only be accessed by the signed-in owner.
            </p>
            <Link to="/archive" className="btn btn--glass">
              <ArrowLeft size={15} /> Back to Archive
            </Link>
          </div>
        </main>
      </Layout>
    );
  }

  const { entry } = result;
  const moodMeta = getMoodMeta(entry.mood);
  const widthClass = `entry-reader--${settings.appearance.readingWidth}`;
  const proseClass = `prose${settings.appearance.serifScale === 'large' ? ' prose--large' : ''}`;

  return (
    <Layout tone="cream">
      <ReadingProgress />
      <main className="page-content">
        <div className="entry-topbar">
          <Link to="/archive" className="entry-back-link entry-back-link--light">
            <ArrowLeft size={16} /> Back to Archive
          </Link>

          {isOwner && (
            <Link to={`/edit/${entry.id}`} className="btn btn--light btn--sm">
              <PenLine size={14} /> Edit entry
            </Link>
          )}
        </div>

        <article className={`entry-article paper-surface ${widthClass}`}>
          <div className="entry-body">
            <header className="entry-header">
              <div className="entry-meta">
                <span className={`badge badge--${entry.visibility}`}>
                  {entry.visibility === 'private' && <Lock size={11} />}
                  {entry.visibility === 'public' ? 'Public' : 'Private'}
                </span>
                {entry.status === 'draft' && <span className="badge badge--draft">Draft</span>}
                {entry.chapterName && <span className="entry-meta__item">{entry.chapterName}</span>}
                {moodMeta && <span className="entry-meta__item">Mood: {moodMeta.label}</span>}
              </div>

              <h1 className="serif-title entry-title">{entry.title}</h1>

              <div className="entry-submeta">
                <span>
                  <Calendar size={14} /> {formatLongDate(entry.storyDate)}
                </span>
                <span>
                  <Clock size={14} /> {entry.readingTimeMinutes} min read
                </span>
                <span>{entry.wordCount.toLocaleString()} words</span>
              </div>
            </header>

            {entry.coverImage && (
              <figure className="entry-cover">
                <AuthenticatedImage
                  asset={entry.coverImage}
                  alt={entry.coverImage.alt || entry.title}
                />
              </figure>
            )}

            <div className={proseClass}>
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  img: ({ src, alt }) => (
                    <AuthenticatedImage src={src} alt={alt || ''} />
                  ),
                }}
              >
                {entry.content}
              </ReactMarkdown>
            </div>

            {entry.tags.length > 0 && (
              <footer className="entry-tags-footer">
                {entry.tags.map((tag) => (
                  <span key={tag} className="entry-tag-pill">
                    #{tag}
                  </span>
                ))}
              </footer>
            )}
          </div>
        </article>
      </main>
    </Layout>
  );
}

function ReadingProgress() {
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function update() {
      const length = document.documentElement.scrollHeight - window.innerHeight;
      const progress = length > 0 ? Math.min(1, Math.max(0, window.scrollY / length)) : 1;
      if (bar.current) bar.current.style.transform = 'scaleX(' + progress + ')';
    }
    const observer = new ResizeObserver(update);
    observer.observe(document.body);
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    update();
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, []);
  return <div className="reading-progress" ref={bar} aria-hidden="true" />;
}
