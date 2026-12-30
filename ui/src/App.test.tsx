import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import App, { Vaccines } from './App';
import shcJwsFixtures from './fixtures';

class MockEventSource {
  addEventListener = jest.fn();
  close = jest.fn();
}

function createSampleVaccine(id = 0) {
  return {
    id,
    jws: 'custom-jws',
    payload: {
      iss: 'https://example.org',
      nbf: 1650000000,
      vc: {
        type: ['https://smarthealth.cards#immunization'],
        credentialSubject: {
          fhirVersion: '4.0.1',
          fhirBundle: {
            entry: [
              { resource: { name: [{ given: ['Jane'], family: 'Doe' }] } },
              {
                resource: {
                  occurrenceDateTime: '2022-05-01',
                  vaccineCode: { coding: [{ code: '208' }] },
                  performer: [{ actor: { display: 'Test Clinic' } }],
                },
              },
            ],
          },
        },
      },
    },
  };
}

function renderApp(initialPath = '/') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <Routes>
        <Route path="/" element={<App />}>
          <Route index element={<Vaccines />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

beforeEach(() => {
  localStorage.clear();
  (global as any).EventSource = MockEventSource;
  (global as any).fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input.toString();
    if (url.endsWith('/subscribe')) {
      return {
        json: async () => ({ subscribe: 'http://localhost:8000/api/subscribe/mock-ticket' }),
      } as Response;
    }
    if (init?.method === 'DELETE') {
      return {
        json: async () => 'true',
      } as Response;
    }
    return {
      json: async () => ({}),
    } as Response;
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

test('shows empty vaccines list and Load sample data button on first load', () => {
  renderApp();

  const list = screen.getByRole('list');
  expect(list.querySelectorAll('li')).toHaveLength(0);
  expect(screen.getByRole('button', { name: /load sample data/i })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /clear all data/i })).toBeInTheDocument();
  expect(localStorage.getItem('vaccines')).toBeNull();
});

test('loads sample data into localStorage when clicking Load sample data', async () => {
  renderApp();

  fireEvent.click(screen.getByRole('button', { name: /load sample data/i }));

  await waitFor(() => {
    const list = screen.getByRole('list');
    expect(list.querySelectorAll('li')).toHaveLength(shcJwsFixtures.length);
    expect(localStorage.getItem('vaccines')).not.toBeNull();
  });

  const savedVaccines = JSON.parse(localStorage.getItem('vaccines') || '{}');
  expect(Object.keys(savedVaccines)).toHaveLength(shcJwsFixtures.length);
  expect(screen.queryByRole('button', { name: /load sample data/i })).not.toBeInTheDocument();
});

test('shows vaccines from localStorage on subsequent loads', () => {
  localStorage.setItem('vaccines', JSON.stringify({ 0: createSampleVaccine(0) }));

  renderApp();

  const items = screen.getByRole('list').querySelectorAll('li');
  expect(items).toHaveLength(1);
  expect(items[0]).toHaveTextContent(/2022-05-01 Jane Doe/);
  expect(items[0]).toHaveTextContent(/at Test Clinic/);
  expect(screen.queryByRole('button', { name: /load sample data/i })).not.toBeInTheDocument();
});

test('clears all data and resets app state when clicking Clear all data', async () => {
  localStorage.setItem('vaccines', JSON.stringify({ 0: createSampleVaccine(0) }));
  localStorage.setItem(
    'shlinks',
    JSON.stringify({
      0: {
        id: 0,
        name: 'All Vaccines',
        shlinks: {
          1: {
            id: 1,
            label: 'All Vaccines',
            serverConfig: {},
            serverStatus: { id: 'shl-1', managementToken: 'tok-1', active: true, recipients: [] },
            uploads: { 0: 'present' },
          },
        },
      },
      1: {
        id: 1,
        name: 'School Vaccines',
        shcTypes: ['#immunization'],
        shlinks: {},
      },
    }),
  );

  renderApp();

  expect(screen.getByRole('list').querySelectorAll('li')).toHaveLength(1);

  fireEvent.click(screen.getByRole('button', { name: /clear all data/i }));

  await waitFor(() => {
    expect(screen.getByRole('list').querySelectorAll('li')).toHaveLength(0);
    expect(localStorage.getItem('vaccines')).toBeNull();
    expect(localStorage.getItem('shlinks')).toBeNull();
  });

  expect(screen.getByRole('button', { name: /load sample data/i })).toBeInTheDocument();
  expect(global.fetch).toHaveBeenCalledWith(
    expect.stringMatching(/\/shl\/shl-1$/),
    expect.objectContaining({ method: 'DELETE' }),
  );
});
