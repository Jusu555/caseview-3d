import { useId, useState, type ReactNode } from 'react';
import { MARKETPLACES } from './marketplaces';
import { LogoMark } from './Logo';
import { IconArrowRight, IconChevron } from './Icons';
import { enterStudio, focusCaseInput, openFilePicker } from './actions';
import { Reveal } from './Reveal';

export function HowItWorks() {
  const steps = [
    {
      title: 'Choose your iPhone.',
      body: 'Pick any model in the iPhone 18 family and its finish. Every body is built to published dimensions — unreleased models are clearly marked as estimates.',
    },
    {
      title: 'Paste a case link.',
      body: 'Drop in a listing from the store you’re already shopping. We read the product photos, colours and features — or upload a photo yourself.',
    },
    {
      title: 'See it, fitted.',
      body: 'The case is rebuilt around the phone — walls, camera lip, MagSafe ring and artwork. Rotate it, pull it apart, compare with and without.',
    },
  ];
  return (
    <section id="how" className="section" aria-labelledby="how-h">
      <div className="section-inner">
        <Reveal className="section-head-row">
          <div>
            <p className="kicker">How it works</p>
            <h2 id="how-h" className="display-2">
              From listing to fitted
              <br />
              <span className="muted-ink">in about ten seconds.</span>
            </h2>
          </div>
        </Reveal>
        <ol className="steps">
          {steps.map((s, i) => (
            <Reveal as="li" key={s.title} className="step" delay={i * 90}>
              <span className="step-num" aria-hidden="true">
                {i + 1}
              </span>
              <h3>{s.title}</h3>
              <p>{s.body}</p>
            </Reveal>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function Stores() {
  return (
    <section id="stores" className="section section-tint" aria-labelledby="stores-h">
      <div className="section-inner">
        <Reveal className="section-head-row">
          <div>
            <p className="kicker">Supported stores</p>
            <h2 id="stores-h" className="display-2">
              Works with your
              <br />
              <span className="muted-ink">favourite stores.</span>
            </h2>
          </div>
          <p className="section-aside">
            Paste a product link from any of these marketplaces. Most other shops work too — and when a store blocks us, a product photo does the same job.
          </p>
        </Reveal>
        <Reveal as="ul" className="wordmarks" delay={60}>
          {MARKETPLACES.map((m) => (
            <li key={m.id} className={`wordmark wordmark-${m.id}`}>
              <span className="wordmark-name">{m.name}</span>
              <span className="wordmark-sub">{m.regions}</span>
            </li>
          ))}
          <li className="wordmark wordmark-any">
            <button type="button" className="wordmark-btn" onClick={openFilePicker}>
              <span className="wordmark-name">Any photo</span>
              <span className="wordmark-sub">Upload instead →</span>
            </button>
          </li>
        </Reveal>
        <p className="fineprint">Store names are trademarks of their respective owners. CaseView 3D is independent and not endorsed by any marketplace.</p>
      </div>
    </section>
  );
}

const FAQS: { q: string; a: ReactNode }[] = [
  {
    q: 'How accurate is the preview?',
    a: (
      <>
        Phone bodies are modelled from published dimensions to within about a millimetre; camera and button placement is measured from reference imagery. Case shape,
        colour and artwork are reconstructed from the listing photos, so the result is a faithful visual guide — not a manufacturing drawing. Each scan reports how
        much the scanner could see.
      </>
    ),
  },
  {
    q: 'Why can I pick iPhone 18, 18e and Air 2 already?',
    a: (
      <>
        These models are expected in 2027. Their dimensions are estimates derived from their direct predecessors and are labelled “Expected 2027” wherever they
        appear. Treat cases advertised for unreleased models with care until official specs are published.
      </>
    ),
  },
  {
    q: 'What happens to the links I paste?',
    a: (
      <>
        Links are fetched once to read the public product page. They aren’t stored on our servers beyond a short-lived cache that makes repeat scans fast. Your recent
        cases live only in this browser, and you can clear them at any time.
      </>
    ),
  },
  {
    q: 'Why do some stores block scanning?',
    a: (
      <>
        Some marketplaces protect their pages from automated visits with bot checks or region locks. When that happens we’ll say so — save a product photo from the
        listing and{' '}
        <button type="button" className="text-link" onClick={openFilePicker}>
          upload it
        </button>{' '}
        instead. Photos are analysed the same way.
      </>
    ),
  },
  {
    q: 'Does it work on my phone?',
    a: <>Yes. Drag to rotate, pinch to zoom, and use the control bar under the phone for views, the case toggle and more.</>,
  },
];

function FaqItem({ q, a, defaultOpen = false }: { q: string; a: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <li className="faq-item" data-open={open}>
      <h3>
        <button type="button" aria-expanded={open} aria-controls={`${id}-a`} id={`${id}-q`} onClick={() => setOpen((o) => !o)}>
          <span>{q}</span>
          <IconChevron className="faq-chev" />
        </button>
      </h3>
      <div className="faq-a" id={`${id}-a`} role="region" aria-labelledby={`${id}-q`} hidden={!open}>
        <p>{a}</p>
      </div>
    </li>
  );
}

export function Faq() {
  return (
    <section id="faq" className="section" aria-labelledby="faq-h">
      <div className="section-inner faq-layout">
        <Reveal>
          <p className="kicker">FAQ</p>
          <h2 id="faq-h" className="display-2">
            Questions,
            <br />
            <span className="muted-ink">answered.</span>
          </h2>
        </Reveal>
        <Reveal as="ul" className="faq" delay={80}>
          {FAQS.map((f, i) => (
            <FaqItem key={f.q} q={f.q} a={f.a} defaultOpen={i === 0} />
          ))}
        </Reveal>
      </div>
    </section>
  );
}

export function ClosingCta() {
  return (
    <section className="closing" aria-labelledby="closing-h">
      <Reveal className="section-inner closing-inner">
        <h2 id="closing-h" className="display-1">
          Your next case,
          <br />
          <span className="muted-ink">seen first.</span>
        </h2>
        <button type="button" className="btn btn-primary btn-lg" onClick={() => focusCaseInput()}>
          Try it on <IconArrowRight size={18} />
        </button>
      </Reveal>
    </section>
  );
}

export function Footer() {
  const cols: { title: string; links: { label: string; href?: string; onClick?: () => void }[] }[] = [
    {
      title: 'Product',
      links: [
        { label: 'Try-on studio', onClick: () => enterStudio() },
        { label: 'Curated cases', href: '#cases' },
        { label: 'The lineup', href: '#lineup' },
        { label: 'Supported stores', href: '#stores' },
      ],
    },
    {
      title: 'Resources',
      links: [
        { label: 'How it works', href: '#how' },
        { label: 'FAQ', href: '#faq' },
        { label: 'Upload a photo', onClick: openFilePicker },
        { label: 'GitHub', href: 'https://github.com/' },
      ],
    },
    {
      title: 'Legal',
      links: [
        { label: 'Privacy', href: '#faq' },
        { label: 'Terms', href: '#faq' },
        { label: 'Trademarks', href: '#stores' },
      ],
    },
  ];
  return (
    <footer className="footer">
      <div className="section-inner">
        <div className="footer-top">
          <div className="footer-brand">
            <span className="footer-logo">
              <LogoMark size={28} />
              CaseView 3D
            </span>
            <p>See the case before you buy it. A virtual try-on studio for the iPhone 18 family.</p>
          </div>
          {cols.map((c) => (
            <nav key={c.title} className="footer-col" aria-label={c.title}>
              <p className="footer-col-title">{c.title}</p>
              <ul>
                {c.links.map((l) => (
                  <li key={l.label}>
                    {l.href ? (
                      <a href={l.href} {...(l.href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                        {l.label}
                      </a>
                    ) : (
                      <button type="button" onClick={l.onClick}>
                        {l.label}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>
        <div className="footer-bottom">
          <p className="footer-disclaimer">Not affiliated with Apple Inc. iPhone is a trademark of Apple Inc. Dimensions for unreleased models are estimates.</p>
          <p>© {new Date().getFullYear()} CaseView 3D</p>
        </div>
      </div>
    </footer>
  );
}
