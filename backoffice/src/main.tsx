import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { ClientApi } from './api/client';
import { App } from './App';
import './styles.css';

createRoot(document.getElementById('racine')!).render(
  <StrictMode>
    <BrowserRouter>
      <App api={new ClientApi()} />
    </BrowserRouter>
  </StrictMode>,
);
