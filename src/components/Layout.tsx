import type { ReactNode } from 'react';
import { Navbar } from '@/components/Navbar';

export type PageTone = 'navy' | 'cream' | 'ice';

interface LayoutProps {
  children: ReactNode;
  hideFooter?: boolean;
  tone?: PageTone;
}

export function Layout({ children, hideFooter = false, tone = 'navy' }: LayoutProps) {
  return (
    <div className={`page-shell page-shell--${tone}`}>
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
