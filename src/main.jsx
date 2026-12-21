import './lib/safeStorage'   // first: before anything reads localStorage
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import AppErrorBoundary from './components/AppErrorBoundary.jsx'
import { installErrorReporting, reloadOnceForNewVersion } from './lib/errorReport'

installErrorReporting();
// Vite's signal that a JS file of an older version could not be loaded (a new version was deployed): reload once.
window.addEventListener('vite:preloadError', (e) => {
  if (reloadOnceForNewVersion(e?.payload?.message)) e.preventDefault();
});

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
)
