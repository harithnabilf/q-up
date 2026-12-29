import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/inter';
import App from './App.jsx';
import { unlockSound } from './lib/sound.js';
import './styles.css';

// Phones only allow sound after a tap. Any tap on the page will do.
document.addEventListener('click', unlockSound);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
