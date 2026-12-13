import { useEffect, useState } from 'react';
import { useStudio } from '../state/store';
import { Logo } from './Logo';
import { IconArrowRight, IconGithub, IconMoon, IconSun } from './Icons';
import { focusCaseInput } from './actions';

const LINKS = [
  { href: '#cases', label: 'Cases' },
  { href: '#lineup', label: 'Lineup' },
  { href: '#how', label: 'How it works' },
  { href: '#stores', label: 'Stores' },
  { href: '#faq', label: 'FAQ' },
];

export function Nav() {
  const theme = useStudio((s) => s.theme);
  const toggleTheme = useStudio((s) => s.toggleTheme);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);

  return (
    <header className="nav" data-scrolled={scrolled}>
      <div className="nav-inner">
        <a href="#try-on" className="nav-brand" aria-label="CaseView 3D — home">
          <Logo />
        </a>
        <nav aria-label="Primary" className="nav-links">
          {LINKS.map((l) => (
            <a key={l.href} href={l.href}>
              {l.label}
            </a>
          ))}
        </nav>
        <div className="nav-actions">
          <button
            type="button"
            className="icon-btn"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Light theme' : 'Dark theme'}
          >
            {theme === 'dark' ? <IconSun /> : <IconMoon />}
          </button>
          <a className="icon-btn nav-gh" href="https://github.com/" target="_blank" rel="noopener noreferrer" aria-label="GitHub (opens in new tab)" title="GitHub">
            <IconGithub />
          </a>
          <button type="button" className="btn btn-primary btn-sm nav-cta" onClick={focusCaseInput}>
            Try it on <IconArrowRight size={14} />
          </button>
        </div>
      </div>
    </header>
  );
}
