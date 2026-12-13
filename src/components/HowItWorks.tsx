function PasteArt() {
  return (
    <svg viewBox="0 0 240 150" className="how-art" aria-hidden="true" focusable="false">
      <rect x="16" y="18" width="208" height="114" rx="12" className="a-line" />
      <path d="M16 42h208" className="a-line" />
      <circle cx="32" cy="30" r="3" className="a-fill-soft" />
      <circle cx="44" cy="30" r="3" className="a-fill-soft" />
      <circle cx="56" cy="30" r="3" className="a-fill-soft" />
      <rect x="36" y="70" width="168" height="34" rx="17" className="a-line" />
      <path d="M54 87h70" className="a-line a-thin" />
      <path d="M128 78v18" className="a-line" />
      <rect x="146" y="76" width="50" height="22" rx="11" className="a-accent" />
    </svg>
  );
}

function ScanArt() {
  return (
    <svg viewBox="0 0 240 150" className="how-art" aria-hidden="true" focusable="false">
      <rect x="44" y="14" width="96" height="122" rx="10" className="a-line" />
      <rect x="70" y="26" width="44" height="90" rx="9" className="a-line" />
      <rect x="75" y="31" width="18" height="18" rx="5" className="a-fill-soft" />
      <path d="M36 70h112" className="a-accent-line" />
      <circle cx="176" cy="44" r="9" className="a-fill-soft" />
      <circle cx="176" cy="70" r="9" className="a-line" />
      <circle cx="176" cy="96" r="9" className="a-fill" />
      <path d="M196 44h18M196 70h12M196 96h16" className="a-line a-thin" />
    </svg>
  );
}

function FitArt() {
  return (
    <svg viewBox="0 0 240 150" className="how-art" aria-hidden="true" focusable="false">
      <ellipse cx="120" cy="124" rx="76" ry="14" className="a-line a-thin a-dash" />
      <g transform="translate(120 66) skewY(-5)">
        <rect x="-28" y="-56" width="56" height="112" rx="12" className="a-line" />
        <rect x="-23.5" y="-51.5" width="47" height="103" rx="9" className="a-fill-soft" />
        <rect x="-19" y="-47" width="22" height="22" rx="6" className="a-line" />
      </g>
      <path d="M152 136.6c16-2 30-6 38-11.5" className="a-accent-line" />
      <path d="M183 121.5l7.5 3-4.5 6.5" className="a-accent-line" />
    </svg>
  );
}

const STEPS = [
  {
    title: 'Paste a link',
    body: 'Copy the address of any case listing — Amazon, Shopee, Lazada, AliExpress, Temu and more — or upload a photo of the case.',
    art: <PasteArt />,
  },
  {
    title: 'We scan the listing',
    body: 'We read the title and photos, pick out the case, its colours and finish, and note details like a MagSafe ring or a raised camera lip.',
    art: <ScanArt />,
  },
  {
    title: 'See it on your phone',
    body: 'The case is fitted to a true-to-size iPhone 18 model. Turn it around, take it off and put it back on, then save the view.',
    art: <FitArt />,
  },
];

export function HowItWorks() {
  return (
    <section id="how" className="section" aria-labelledby="how-h">
      <div className="container">
        <div className="section-head" data-reveal>
          <h2 id="how-h" className="display-2">
            From listing to your phone in a few seconds.
          </h2>
        </div>
        <ol className="how">
          {STEPS.map((s, i) => (
            <li key={s.title} className="how-step" data-reveal style={{ transitionDelay: `${i * 80}ms` }}>
              <div className="how-media">{s.art}</div>
              <h3 className="how-title">{s.title}</h3>
              <p className="how-body">{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
