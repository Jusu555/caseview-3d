import { useEffect, useRef, useState } from 'react';
import { Wordmark } from './Mark';
import { IconClose, IconMenu } from './Icons';
import { focusPrimaryAction } from './scroll';

export const NAV_LINKS: { href: string; label: string }[] = [
  { href: '#try-on', label: 'Try on' },
  { href: '#lineup', label: 'Lineup' },
  { href: '#styles', label: 'Case styles' },
  { href: '#how', label: 'How it works' },
  { href: '#stores', label: 'Stores' },
  { href: '#faq', label: 'FAQ' },
];

export function Nav() {
  const [solid, setSolid] = useState(false);
  const [open, setOpen] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  // Transparent over the hero, solid once the page content scrolls underneath.
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const hero = document.getElementById('try-on');
      const limit = hero ? hero.offsetHeight - 72 : 400;
      setSolid(window.scrollY > limit);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  // Menu sheet: Escape closes, focus moves into the sheet.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        toggleRef.current?.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    sheetRef.current?.querySelector<HTMLElement>('a')?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);

  const tryIt = () => {
    setOpen(false);
    focusPrimaryAction();
  };

  return (
    <header className="nav" data-solid={solid || open} data-open={open}>
      <div className="nav-inner">
        <a href="#try-on" className="nav-brand" aria-label="CaseView 3D, back to top" onClick={() => setOpen(false)}>
          <Wordmark />
        </a>
        <nav className="nav-links" aria-label="Primary">
          {NAV_LINKS.map((l) => (
            <a key={l.href} href={l.href}>
              {l.label}
            </a>
          ))}
        </nav>
        <div className="nav-actions">
          <button type="button" className="btn btn-accent btn-sm" onClick={tryIt}>
            Try it on
          </button>
          <button
            ref={toggleRef}
            type="button"
            className="nav-toggle"
            aria-expanded={open}
            aria-controls="nav-sheet"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <IconClose size={22} /> : <IconMenu size={22} />}
          </button>
        </div>
      </div>
      <div id="nav-sheet" ref={sheetRef} className="nav-sheet" hidden={!open}>
        <nav aria-label="Menu">
          {NAV_LINKS.map((l) => (
            <a key={l.href} href={l.href} onClick={() => setOpen(false)}>
              {l.label}
            </a>
          ))}
        </nav>
        <button type="button" className="btn btn-accent btn-lg nav-sheet-cta" onClick={tryIt}>
          Try it on
        </button>
      </div>
    </header>
  );
}
