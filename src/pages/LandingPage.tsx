import { Link } from 'react-router-dom';
import { ArrowRight, ImagePlus } from 'lucide-react';
import { Layout } from '@/components/Layout';
import { useAuth } from '@/context/AuthContext';
import { useSiteSettings } from '@/hooks/useSiteSettings';
import { DEFAULT_SITE_SETTINGS } from '@/types/journal';

export function LandingPage() {
  const { isOwner } = useAuth();
  const { data: settings = DEFAULT_SITE_SETTINGS } = useSiteSettings();
  const photoUrl = settings.landingPhoto?.secureUrl ?? null;

  return (
    <Layout hideFooter>
      <main
        className={`landing-hero${photoUrl ? ' landing-hero--has-photo' : ''}`}
        style={photoUrl ? { backgroundImage: `url(${photoUrl})` } : undefined}
      >
        <div className="landing-hero__scrim" aria-hidden="true" />

        <div className="landing-hero__content">
          <img
            src="/owlleeve-logo.png"
            alt="Owlleeve"
            className="landing-hero__owl"
            width={62}
            height={62}
          />

          <p className="landing-hero__greeting">{settings.heroGreeting || "hi, i'm"}</p>

          <h1 className="landing-hero__name serif-title">
            <span>{settings.heroNameFirst || 'olivia'}</span>{' '}
            <span className="landing-hero__name-accent">
              {settings.heroNameSecond || 'oktaviani'}
            </span>
          </h1>

          <p className="landing-hero__description">
            {settings.heroDescription ||
              'a place for my thoughts, stories, and little moments'}
          </p>

          <div className="landing-hero__cta-row">
            <Link to="/archive" className="btn btn--glass landing-hero__cta">
              Explore My Journal
              <ArrowRight size={16} />
            </Link>

            {isOwner && !photoUrl && (
              <Link to="/settings" className="btn btn--ghost btn--sm">
                <ImagePlus size={15} />
                Set Landing Photo
              </Link>
            )}
          </div>
        </div>

        <div className="landing-hero__scroll-note" aria-hidden="true">
          <span>owlleeve journal</span>
        </div>
      </main>
    </Layout>
  );
}
