import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, Pause, Play } from 'lucide-react';
import { getCoverImageStyle } from '@/components/AuthenticatedImage';
import { Layout } from '@/components/Layout';
import { useSiteSettings } from '@/hooks/useSiteSettings';
import { previewOptions } from '@/hooks/usePreviews';
import { DEFAULT_SITE_SETTINGS } from '@/types/journal';
import { formatStoryDate } from '@/utils/text';

function CoverOwl({ paused }: { paused: boolean }) {
  const owl = useRef<HTMLButtonElement>(null);
  const [wink, setWink] = useState(false);
  useEffect(() => {
    const el = owl.current;
    if (!el || paused) return;
    const track = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const rect = el.getBoundingClientRect();
      const dx = e.clientX - rect.left - rect.width / 2;
      const dy = e.clientY - rect.top - rect.height * .36;
      const distance = Math.max(130, Math.hypot(dx, dy));
      el.style.setProperty('--eye-x', (dx / distance * 20) + '%');
      el.style.setProperty('--eye-y', (dy / distance * 20) + '%');
    };
    window.addEventListener('pointermove', track, { passive: true });
    return () => window.removeEventListener('pointermove', track);
  }, [paused]);
  useEffect(() => {
    if (!wink) return;
    const timer = window.setTimeout(() => setWink(false), 1450);
    return () => window.clearTimeout(timer);
  }, [wink]);
  return (
    <button type="button" className="cover-owl" ref={owl} aria-label="Say hi to Mori"
      data-wink={wink} onClick={() => setWink(true)}>
      <img src="/assets/writing.webp" alt="" width="1040" height="770" fetchPriority="high" />
      <i className="owl-eye" /><i className="owl-eye owl-eye--right" />
      {wink && <span className="owl-hello">Hoot hoot!</span>}
    </button>
  );
}

export function LandingPage() {
  const { data: settings = DEFAULT_SITE_SETTINGS } = useSiteSettings();
  const { data: latest } = useQuery({
    ...previewOptions,
    select: entries => entries.find(entry => entry.visibility === 'public' && entry.slug),
  });
  const [paused, setPaused] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [flights, setFlights] = useState(0);
  const name = settings.heroNameFirst.trim() || 'Olivia';
  return (
    <Layout hideFooter>
      <main className="cover" data-paused={paused}>
        <section className="meadow">
          <img className="cloud" src="/assets/cloud.webp" alt="" />
          <img className="daisy" src="/assets/daisy.webp" alt="" />
          <div className="cover-stage">
            <div className="cover-type">
              <h1 className={name.length > 7 ? 'long-name' : ''}>{name}’s <em>Journal</em></h1>
              <p>{settings.heroDescription || DEFAULT_SITE_SETTINGS.heroDescription}</p>
            </div>
            <CoverOwl paused={paused} />
            <button className="plane" type="button" aria-label="Fly the paper plane" onClick={() => setFlights(n => n + 1)}>
              <svg viewBox="0 0 240 85" fill="none" aria-hidden="true">
                <path d="M42 47 Q91 92 116 40 C140 -14 72 0 115 48 S199 16 234 59" stroke="#df3020" strokeWidth="3" strokeLinecap="round" strokeDasharray="8 6"/>
                <g key={flights} className={flights ? 'launched' : ''}>
                  <path d="M2 5 81 15 54 36 46 57 33 34Z" fill="#fffbea"/>
                  <path d="M2 5 54 36 46 57 33 34Z" fill="#c2ab89"/>
                  <path d="M2 5 44 32 46 57 33 34Z" fill="#f3e2bd"/>
                </g>
              </svg>
            </button>
            <button className="motion" type="button" aria-label={paused ? 'Play scenery' : 'Pause scenery'} onClick={() => setPaused(!paused)}>
              {paused ? <Play size={17}/> : <Pause size={17}/>}
            </button>
          </div>
        </section>
        <Link className="latest" to={latest ? '/entry/' + latest.slug : '/archive'}>
          <span className="latest-photo-wrap">
            <img
              className="latest-photo"
              src={latest?.coverImage?.secureUrl || '/assets/records.webp'}
              style={getCoverImageStyle(latest?.coverImage)}
              alt=""
            />
          </span>
          <div>
            <div className="eyebrow">{latest ? 'Latest entry' : 'The collection'} {latest && <time>{formatStoryDate(latest.storyDate)}</time>}</div>
            <h2>{latest?.title || 'Explore the archive'} <ArrowUpRight aria-hidden="true"/></h2>
          </div>
        </Link>
      </main>
    </Layout>
  );
}
