import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initLiveUpdater } from './services/pwa/liveUpdater';

async function bootstrapApp() {
  if (import.meta.env.DEV) {
    const { restoreDevSandboxIfEnabled } = await import('./dev/devSandboxRepository');
    restoreDevSandboxIfEnabled();
  }
  initLiveUpdater();
  createRoot(document.getElementById('root')!).render(<App />);
}

void bootstrapApp();
