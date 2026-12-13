import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { useStudio } from './state/store';
import './styles/global.css';

if (import.meta.env.DEV) {
  // Handy for debugging / e2e: window.__caseview.getState()
  (window as unknown as { __caseview: typeof useStudio }).__caseview = useStudio;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
