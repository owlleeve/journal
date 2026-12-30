import { useEffect, useRef, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Archive, KeyRound, Search, BarChart3, LogOut, Menu, PenLine, Settings, X } from 'lucide-react';
import { useSiteSettings } from '@/hooks/useSiteSettings';
import { DEFAULT_SITE_SETTINGS } from '@/types/journal';
import { useAuth } from '@/context/AuthContext';
import type { PageTone } from '@/components/Layout';

interface NavbarProps {
  tone?: PageTone;
}

export function Navbar({ tone = 'navy' }: NavbarProps) {
  const { isOwner, signOut } = useAuth();
  const about = useRef<HTMLDialogElement>(null);
  const { data: info = DEFAULT_SITE_SETTINGS } = useSiteSettings();
  const photo = info.landingPhoto?.secureUrl || info.ownerAvatar?.secureUrl;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const isLightSurface = tone === 'cream' || tone === 'ice';

  const closeDrawer = () => setDrawerOpen(false);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `navbar__link${isActive ? ' navbar__link--active' : ''}`;

  const drawerLinkClass = ({ isActive }: { isActive: boolean }) =>
    `owner-drawer__link${isActive ? ' owner-drawer__link--active' : ''}`;

  return (
    <>
      <header className={`navbar${isLightSurface ? ' navbar--light' : ''}`}>
        <div className="navbar__inner">
          <Link to="/" className="navbar__brand" onClick={closeDrawer}>
            <img
              src="/eyes.svg"
              alt="Owlleeve"
              className="navbar__logo"
              width={32}
              height={32}
            />
            <span>owlleeve</span>
          </Link>

          {/* Desktop navigation (and compact Guest navigation on mobile) */}
          <nav
            className={`navbar__nav${isOwner ? ' navbar__nav--owner' : ''}`}
            aria-label="Main navigation"
          >
            <NavLink to="/" className={navLinkClass} end>Home</NavLink>
            <NavLink to="/archive" className={navLinkClass}>
              Archive
            </NavLink>

            {isOwner ? (
              <>
                <NavLink to="/write" className={navLinkClass}>
                  Write
                </NavLink>
                <NavLink to="/insights" className={navLinkClass}>
                  Insights
                </NavLink>
                <NavLink to="/settings" className={navLinkClass}>
                  Settings
                </NavLink>
                <button
                  type="button"
                  onClick={() => void signOut()}
                  className="navbar__signout"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut size={15} strokeWidth={1.85} />
                  <span className="navbar__signout-label">Sign out</span>
                </button>
              </>
            ) : (
              <>
                <button type="button" className="navbar__link" onClick={() => about.current?.showModal()}>About</button>
                <Link to="/archive#search" className="navbar__link" aria-label="Search stories"><Search size={19} /></Link>
                <NavLink to="/login" className={navLinkClass} title="Owner login" aria-label="Owner login"><KeyRound size={17} /></NavLink>
              </>
            )}
          </nav>

          {/* Mobile hamburger button ONLY when Owner is logged in */}
          {isOwner && (
            <button
              type="button"
              className="navbar__mobile-menu-btn"
              aria-label="Open owner menu"
              aria-expanded={drawerOpen}
              aria-controls="owner-mobile-drawer"
              onClick={() => setDrawerOpen(true)}
            >
              <Menu size={22} strokeWidth={1.85} />
            </button>
          )}
        </div>
      </header>

      <dialog className="about" ref={about} aria-labelledby="about-heading"
        onClick={e => { if (e.target === e.currentTarget) about.current?.close(); }}>
        <div className="about-inner">
          <button className="close-about" aria-label="Close about" onClick={() => about.current?.close()}><X /></button>
          <img src={photo || '/assets/sleep.webp'} alt={photo ? info.ownerName : ''} loading="lazy" />
          <div>
            <span>{info.heroGreeting}</span>
            <h2 id="about-heading">{info.heroNameFirst} <em>{info.heroNameSecond}</em></h2>
            <p>{info.aboutBio}</p>
            <Link to="/archive" onClick={() => about.current?.close()}>Read my journal ↗</Link>
          </div>
        </div>
      </dialog>
      {/* Right-side Mobile Drawer for logged-in Owner */}
      {isOwner && (
        <>
          <div
            className={`owner-drawer-overlay${drawerOpen ? ' owner-drawer-overlay--open' : ''}`}
            onClick={closeDrawer}
            aria-hidden="true"
          />

          <aside
            id="owner-mobile-drawer"
            className={`owner-drawer${drawerOpen ? ' owner-drawer--open' : ''}`}
            aria-label="Owner navigation"
            aria-hidden={!drawerOpen} inert={!drawerOpen}
          >
            <div className="owner-drawer__header">
              <span className="owner-drawer__brand">
                <img src="/eyes.svg" alt="Owlleeve" width={28} height={28} />
                <span>owlleeve</span>
              </span>
              <button
                type="button"
                className="owner-drawer__close"
                aria-label="Close owner menu"
                onClick={closeDrawer}
              >
                <X size={20} strokeWidth={1.85} />
              </button>
            </div>

            <nav className="owner-drawer__nav">
              <NavLink to="/archive" className={drawerLinkClass} onClick={closeDrawer}>
                <Archive size={17} strokeWidth={1.8} />
                <span>Archive</span>
              </NavLink>
              <NavLink to="/write" className={drawerLinkClass} onClick={closeDrawer}>
                <PenLine size={17} strokeWidth={1.8} />
                <span>Write</span>
              </NavLink>
              <NavLink to="/insights" className={drawerLinkClass} onClick={closeDrawer}>
                <BarChart3 size={17} strokeWidth={1.8} />
                <span>Insights</span>
              </NavLink>
              <NavLink to="/settings" className={drawerLinkClass} onClick={closeDrawer}>
                <Settings size={17} strokeWidth={1.8} />
                <span>Settings</span>
              </NavLink>
            </nav>

            <div className="owner-drawer__footer">
              <button
                type="button"
                className="owner-drawer__signout"
                onClick={() => {
                  closeDrawer();
                  void signOut();
                }}
              >
                <LogOut size={16} strokeWidth={1.8} />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </>
      )}
    </>
  );
}
