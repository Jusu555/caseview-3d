import { STORE_NAMES } from './caseInfo';
import { openFilePicker, scrollToStage } from './scroll';

const REGIONS: Record<string, string> = {
  Amazon: 'Worldwide',
  Shopee: 'Southeast Asia, Taiwan, Brazil',
  Lazada: 'Southeast Asia',
  AliExpress: 'Worldwide',
  Temu: 'Worldwide',
  Tokopedia: 'Indonesia',
  eBay: 'Worldwide',
  Walmart: 'US, Canada, Mexico',
  Etsy: 'Worldwide',
};

export function Stores() {
  const upload = () => {
    scrollToStage();
    openFilePicker();
  };
  return (
    <section id="stores" className="section band-dark stores" aria-labelledby="stores-h">
      <div className="container">
        <div className="section-head" data-reveal>
          <h2 id="stores-h" className="display-2">
            Links from the stores you already shop.
          </h2>
          <p className="lede">Short links and app share links work too. Product pages from other shops are scanned on a best-effort basis.</p>
        </div>
        <ul className="store-grid" data-reveal>
          {STORE_NAMES.map((name) => (
            <li key={name}>
              <span className="store-name">{name}</span>
              <span className="store-region">{REGIONS[name]}</span>
            </li>
          ))}
        </ul>
        <div className="stores-note" data-reveal>
          <p>
            An honest note: some stores block automated visits, so a scan can occasionally fail even with a good link. When that happens, save a
            product photo from the listing and upload it — the result is just as good.
          </p>
          <button type="button" className="btn btn-light" onClick={upload}>
            Upload a photo instead
          </button>
        </div>
      </div>
    </section>
  );
}
