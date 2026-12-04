import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Fonts are bundled (no CDN), so the app looks the same offline.
import '@fontsource-variable/inter';
import '@fontsource-variable/fraunces/opsz.css';
import '@fontsource-variable/source-serif-4/opsz.css';
import './index.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
