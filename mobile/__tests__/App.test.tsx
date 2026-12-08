/**
 * @format
 */

import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import App from '../App';

jest.mock('../src/services/api', () => {
  const actual = jest.requireActual('../src/services/api');
  return {
    ...actual,
    authApi: {
      login: jest.fn(() => Promise.resolve({ user: { id: '1', email: 'test@example.com' }, token: 'mock', accessToken: 'mock', refreshToken: 'mock-r' })),
      register: jest.fn(() => Promise.resolve({ user: { id: '1', email: 'test@example.com' }, token: 'mock', accessToken: 'mock', refreshToken: 'mock-r' })),
      getMe: jest.fn(() => Promise.resolve({ id: '1', email: 'test@example.com' })),
      logout: jest.fn(() => Promise.resolve()),
      deleteAccount: jest.fn(() => Promise.resolve({ message: 'deleted' })),
    },
    videosApi: {
      getFeed: jest.fn(() => Promise.resolve({ videos: [], totalPages: 1 })),
    },
    sourcesApi: {
      list: jest.fn(() => Promise.resolve([])),
    },
    notificationsApi: {
      registerDevice: jest.fn(() => Promise.resolve()),
      unregisterDevice: jest.fn(() => Promise.resolve()),
    },
    preferencesApi: {
      get: jest.fn(() => Promise.resolve([])),
      registerDevice: jest.fn(() => Promise.resolve()),
      unregisterDevice: jest.fn(() => Promise.resolve()),
    },
  };
});

test('renders correctly', async () => {
  let tree: ReactTestRenderer.ReactTestRenderer | null = null;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<App />);
  });
  expect(tree).toBeTruthy();
  await ReactTestRenderer.act(async () => {
    tree?.unmount();
  });
});
