import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import App from './App.jsx';
import AdminApp from './admin/AdminApp.jsx';
import './index.css';

// Pilih aplikasi berdasarkan subdomain:
//   admin.<APP_BASE_DOMAIN>  → AdminApp (super-admin console)
//   selain itu               → App (tenant SaaS)
//
// Bundle sama (mengurangi build complexity), cuma root component yang berbeda.
function pickApp() {
  const host = window.location.hostname.toLowerCase();
  const baseDomain = (import.meta.env.VITE_APP_BASE_DOMAIN || '').toLowerCase();

  if (baseDomain && host === `admin.${baseDomain}`) return AdminApp;
  // fallback dev lokal: ?admin=1 di URL
  if (new URLSearchParams(window.location.search).has('admin')) return AdminApp;
  return App;
}

const Root = pickApp();

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <Root />
      <Toaster position="top-right" />
    </BrowserRouter>
  </React.StrictMode>
);
