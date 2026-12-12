import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { initLiveUpdater } from './services/pwa/liveUpdater';

initLiveUpdater();

createRoot(document.getElementById('root')!).render(<App />);
