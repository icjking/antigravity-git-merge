import React from 'react';
import { createRoot } from 'react-dom/client';
import './theme/darcula.css';
import { ConflictsApp } from './conflicts/ConflictsApp';
import { MergeApp } from './merge/MergeApp';

const rootEl = document.getElementById('root');
if (rootEl) {
  const view = rootEl.dataset.view ?? 'conflicts';
  const root = createRoot(rootEl);
  root.render(
    <React.StrictMode>
      {view === 'merge' ? <MergeApp /> : <ConflictsApp />}
    </React.StrictMode>,
  );
}
