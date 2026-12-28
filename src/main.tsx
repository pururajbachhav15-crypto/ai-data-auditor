import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register offline PWA service worker when supported by the browser
if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  try {
    registerSW({
      immediate: true,
      onRegisterError() {
        // Gracefully ignore in restricted preview iframes
      },
    });
  } catch {
    // Gracefully ignore if service worker registration is unavailable
  }
}

createRoot(document.getElementById('root')!).render(<App />);
