import { useEffect } from 'react';
import { useStudio } from './state/store';
import { useUrlSync } from './state/urlSync';
import { Nav } from './components/Nav';
import { TryOn } from './components/TryOn';
import { Gallery } from './components/Gallery';
import { Lineup } from './components/Lineup';
import { ClosingCta, Faq, Footer, HowItWorks, Stores } from './components/Sections';

export default function App() {
  const theme = useStudio((s) => s.theme);
  useUrlSync();

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute('content', theme === 'dark' ? '#0c0d10' : '#f5f5f7'));
  }, [theme]);

  // Follow the OS theme until the user picks one explicitly.
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = () => {
      let saved: string | null = null;
      try {
        saved = localStorage.getItem('caseview:theme');
      } catch {
        /* ignore */
      }
      if (!saved) {
        const t = mq.matches ? 'dark' : 'light';
        useStudio.setState({ theme: t, background: t });
      }
    };
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  return (
    <>
      <a href="#case-url" className="skip-link">
        Skip to case link
      </a>
      <Nav />
      <main>
        <TryOn />
        <Gallery />
        <Lineup />
        <HowItWorks />
        <Stores />
        <Faq />
        <ClosingCta />
      </main>
      <Footer />
    </>
  );
}
