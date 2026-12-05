import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';
import { testFirestoreConnection } from './services/firebase/client';

registerSW({ immediate: true });
void testFirestoreConnection();

createRoot(document.getElementById('root')!).render(<App />);
