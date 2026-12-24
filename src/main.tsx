import { createRoot } from 'react-dom/client';
import App from './ui/App';
import { registerServiceWorker } from './pwa';
import './ui/styles.css';

createRoot(document.getElementById('root')!).render(<App />);
registerServiceWorker();
