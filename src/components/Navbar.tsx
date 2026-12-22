import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Archive, BarChart3, LogOut, Menu, PenLine, Settings, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import type { PageTone } from '@/components/Layout';

interface NavbarProps {
  tone?: PageTone;
}

export function Navbar({ tone = 'navy' }: NavbarProps) {
  const { isOwner, signOut } = useAuth();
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
              src="/owlleeve-logo.png"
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
              <NavLink to="/login" className={navLinkClass}>
                Owner
              </NavLink>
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
            aria-hidden={!drawerOpen}
          >
            <div className="owner-drawer__header">
              <span className="owner-drawer__brand">
                <img src="/owlleeve-logo.png" alt="Owlleeve" width={28} height={28} />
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
