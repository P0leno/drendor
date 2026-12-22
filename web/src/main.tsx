import React from 'react';
import ReactDOM from 'react-dom/client';
import { App } from './App';
import { initAppleHtmlFlags } from './lib/appleMotion';
import './styles/soar-red.css';

initAppleHtmlFlags();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
