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
      login: jest.fn(() => Promise.resolve({ user: { id: '1', email: 'test@example.com' }, token: 'mock' })),
      register: jest.fn(() => Promise.resolve({ user: { id: '1', email: 'test@example.com' }, token: 'mock' })),
      getMe: jest.fn(() => Promise.resolve({ id: '1', email: 'test@example.com' })),
      logout: jest.fn(() => Promise.resolve()),
    },
    notificationsApi: {
      registerDevice: jest.fn(() => Promise.resolve()),
      unregisterDevice: jest.fn(() => Promise.resolve()),
    },
    sourcesApi: {
      list: jest.fn(() => Promise.resolve([])),
    },
    videosApi: {
      getFeed: jest.fn(() => Promise.resolve({ videos: [], totalPages: 1 })),
    },
    redditApi: {
      getFeed: jest.fn(() => Promise.resolve({ posts: [], totalPages: 1 })),
      listSources: jest.fn(() => Promise.resolve([])),
    },
    contentApi: {
      getFeed: jest.fn(() => Promise.resolve({ posts: [], totalPages: 1 })),
    },
  };
});

test('renders correctly', async () => {
  let tree: ReactTestRenderer.ReactTestRenderer | undefined;
  await ReactTestRenderer.act(async () => {
    tree = ReactTestRenderer.create(<App />);
  });
  expect(tree).toBeDefined();
  await ReactTestRenderer.act(async () => {
    tree?.unmount();
  });
});
