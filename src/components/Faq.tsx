import type { ReactNode } from 'react';
import { IconPlus } from './Icons';

const QA: { id: string; q: string; a: ReactNode }[] = [
  {
    id: 'faq-accuracy',
    q: 'How accurate is the preview?',
    a: (
      <>
        <p>
          The phones are modelled from published dimensions, with camera and button positions measured to within about a millimetre. The case is
          rebuilt from what the listing shows: its colours, finish, transparency and features like a MagSafe ring, camera lip or kickstand.
        </p>
        <p>
          It’s a faithful guide to how a case will look and sit on your phone, not a photograph. Fine print, exact textures and tiny cut-out details
          may differ from the real thing.
        </p>
      </>
    ),
  },
  {
    id: 'faq-estimates',
    q: 'Why are some models marked as estimates?',
    a: (
      <p>
        iPhone 18, iPhone 18e and iPhone Air 2 are expected in 2027 and Apple hasn’t published their dimensions yet. We model them from the phones
        they replace and label them “Expected 2027 · estimated” wherever they appear. We’ll update them when official figures are out. iPhone 18 Pro,
        18 Pro Max and iPhone Duo use Apple’s published measurements.
      </p>
    ),
  },
  {
    id: 'faq-privacy',
    q: 'What happens to the links and photos I share?',
    a: (
      <p>
        Links are used only to fetch the listing and are kept no longer than a short server cache that makes repeat scans faster. Photos you upload
        are analysed in memory and never stored — and when no CaseView server is available, they’re analysed entirely in your browser. There are no
        accounts, and the list of cases you’ve recently tried stays on your device.
      </p>
    ),
  },
  {
    id: 'faq-blocked',
    q: 'Why did a store block the scan?',
    a: (
      <p>
        Some stores protect their pages from automated visits with captchas or sign-in walls, especially during busy periods or for certain regions.
        That’s not something we try to get around. Save a product photo from the listing and upload it instead — the fit and look are worked out the
        same way.
      </p>
    ),
  },
  {
    id: 'faq-wrong-model',
    q: 'The listing is for a different iPhone. What then?',
    a: (
      <p>
        We read the models named in the listing. If they don’t include the phone you’re viewing, you’ll see a note with a one-click switch to the
        right model, so you never judge a case on a phone it wasn’t made for.
      </p>
    ),
  },
  {
    id: 'faq-cost',
    q: 'Does it cost anything?',
    a: <p>No. CaseView 3D is free and open source, and it doesn’t sell cases or take a cut when you buy one.</p>,
  },
];

export function Faq() {
  return (
    <section id="faq" className="section" aria-labelledby="faq-h">
      <div className="container faq-layout">
        <div className="faq-intro" data-reveal>
          <h2 id="faq-h" className="display-2">
            Questions, answered.
          </h2>
          <p className="lede">
            Something else on your mind?{' '}
            <a className="link-inline" href="https://github.com/Jusu555/caseview-3d/issues" target="_blank" rel="noopener noreferrer">
              Ask on GitHub
            </a>
            .
          </p>
        </div>
        <div className="faq-list" data-reveal>
          {QA.map((item) => (
            <details key={item.id} id={item.id} className="faq-item">
              <summary>
                <span>{item.q}</span>
                <IconPlus size={22} />
              </summary>
              <div className="faq-answer">{item.a}</div>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}
