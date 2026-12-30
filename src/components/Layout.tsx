import { useLocation } from 'react-router-dom';
import { useEffect, type ReactNode } from 'react';
import { Navbar } from '@/components/Navbar';

export type PageTone = 'navy' | 'cream' | 'ice';

interface LayoutProps {
  children: ReactNode;
  hideFooter?: boolean;
  tone?: PageTone;
}

export function Layout({ children, hideFooter = false, tone = 'navy' }: LayoutProps) {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [pathname]);
  return (
    <div data-page={pathname.split("/")[1] || "home"} className={`page-shell page-shell--${tone}`}>
      <Navbar tone={tone} />
      {children}
      {!hideFooter && (
        <footer className={`site-footer site-footer--${tone}`}>
          <div className="site-footer__inner">
            <span>owlleeve — personal journal by Olivia Oktaviani</span>
            <span>quiet thoughts, stories &amp; little moments</span>
          </div>
        </footer>
      )}
    </div>
  );
}
