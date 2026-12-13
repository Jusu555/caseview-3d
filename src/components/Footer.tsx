import { PHONES, PHONE_ORDER } from '../data/phones';
import { Wordmark } from './Mark';
import { selectModel } from './scroll';

const REPO = 'https://github.com/Jusu555/caseview-3d';

export function Footer() {
  return (
    <footer className="footer band-dark" aria-labelledby="footer-h">
      <h2 id="footer-h" className="sr-only">
        Site footer
      </h2>
      <div className="container">
        <div className="footer-top">
          <div className="footer-brand">
            <Wordmark />
            <p>See the case on your iPhone before you buy it.</p>
          </div>
          <nav className="footer-cols" aria-label="Footer">
            <div>
              <h3>Product</h3>
              <ul>
                <li>
                  <a href="#try-on">Try a case on</a>
                </li>
                <li>
                  <a href="#styles">Case styles</a>
                </li>
                <li>
                  <a href="#how">How it works</a>
                </li>
                <li>
                  <a href="#stores">Supported stores</a>
                </li>
              </ul>
            </div>
            <div>
              <h3>Lineup</h3>
              <ul>
                {PHONE_ORDER.map((id) => (
                  <li key={id}>
                    <button type="button" className="footer-link" onClick={() => selectModel(id)}>
                      {PHONES[id].name}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <h3>Resources</h3>
              <ul>
                <li>
                  <a href={REPO} target="_blank" rel="noopener noreferrer">
                    GitHub
                  </a>
                </li>
                <li>
                  <a href={`${REPO}/issues`} target="_blank" rel="noopener noreferrer">
                    Report an issue
                  </a>
                </li>
                <li>
                  <a href="#faq">FAQ</a>
                </li>
              </ul>
            </div>
            <div>
              <h3>Legal</h3>
              <ul>
                <li>
                  <a href="#faq-privacy">Privacy</a>
                </li>
                <li>
                  <a href={`${REPO}/blob/main/LICENSE`} target="_blank" rel="noopener noreferrer">
                    MIT License
                  </a>
                </li>
                <li>
                  <a href="#disclaimer">Disclaimer</a>
                </li>
              </ul>
            </div>
          </nav>
        </div>
        <div className="footer-bottom">
          <p id="disclaimer">
            Not affiliated with Apple Inc. iPhone is a trademark of Apple Inc. Dimensions for unreleased models are estimates. Store names are
            trademarks of their respective owners.
          </p>
          <p>© 2026 CaseView 3D</p>
        </div>
      </div>
    </footer>
  );
}
