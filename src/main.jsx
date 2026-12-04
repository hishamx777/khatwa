import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import ErrorBoundary from './components/ErrorBoundary.jsx';
import { installRipple } from './lib/fx.js';
import './styles.css';

installRipple();
if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
createRoot(document.getElementById('root')).render(<ErrorBoundary><App /></ErrorBoundary>);
