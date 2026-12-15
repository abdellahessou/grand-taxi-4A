import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import type { ClientApi } from '../api/client';
import { App } from '../App';

/** Rend l'application entière à l'adresse donnée, avec le client API fourni. */
export function rendreApp(api: ClientApi, adresse = '/') {
  return render(
    <MemoryRouter initialEntries={[adresse]}>
      <App api={api} />
    </MemoryRouter>,
  );
}
