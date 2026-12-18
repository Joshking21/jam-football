// Implements SPEC §11.1 and §19.2 Entry point & font loader
import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@/ui/styles/global.css';

import { App } from './App';
import { ErrorBoundary } from './ui/components/ErrorBoundary';
import { initAssetRegistry } from './assets/registry';
import { splashStage, splashDone } from './ui/splash';
import { useStore } from './state/store';

// The code is in: the second floodlight bank comes on.
splashStage(2);

// Initialize asset registry immediately
initAssetRegistry();

// Dev-only performance probe (?perf=1); completely tree-shaken out of production builds.
if (import.meta.env.DEV && new URLSearchParams(window.location.search).get('perf') === '1') {
  void import('./dev/perfProbe').then((m) => m.startPerfProbe());
}

const rootElement = document.getElementById('root');
if (rootElement) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </React.StrictMode>,
  );
  // The title lifts the splash once its 3D club is drawn (titleLink); a start straight into the club hands over to the
  // club loader when it appears (ClubLoader). Any other first screen: a fallback so the page is never left covered.
  if (useStore.getState().screen !== 'title') setTimeout(splashDone, 12000);
}
