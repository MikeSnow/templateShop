import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { shopConfig } from './config/shop.config';
import './styles.css';

document.documentElement.style.setProperty('--accent', shopConfig.theme.accent);
document.documentElement.style.setProperty('--accent-2', shopConfig.theme.accent2);
document.title = `${shopConfig.name} · ${shopConfig.tagline}`;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
