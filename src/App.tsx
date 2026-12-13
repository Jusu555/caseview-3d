import { useEffect } from 'react';
import { useStudio } from './state/store';
import { useUrlSync } from './state/urlSync';
import { useRevealObserver } from './components/reveal';
import { Nav } from './components/Nav';
import { Hero } from './components/hero/Hero';
import { CaseStyles } from './components/CaseStyles';
import { Lineup } from './components/Lineup';
import { HowItWorks } from './components/HowItWorks';
import { Stores } from './components/Stores';
import { Faq } from './components/Faq';
import { Footer } from './components/Footer';
import { CaptureOverlay } from './components/CaptureOverlay';

export default function App() {
  useUrlSync();
  useRevealObserver();

  useEffect(() => {
    void useStudio.getState().loadDemoCases();
  }, []);

  return (
    <>
      <a href="#case-url" className="skip-link">
        Skip to the case link
      </a>
      <Nav />
      <main id="main">
        <Hero />
        <CaseStyles />
        <Lineup />
        <HowItWorks />
        <Stores />
        <Faq />
      </main>
      <Footer />
      <CaptureOverlay />
    </>
  );
}
