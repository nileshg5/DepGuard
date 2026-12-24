import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import ProjectsPage from './ProjectsPage.jsx';
import { mockApi, renderPage, signedInRoutes } from '../test/helpers.jsx';

const PROJECT = {
  id: 'p1',
  name: 'Storefront',
  description: 'Web shop',
  createdAt: '2026-12-23T10:00:00Z',
  updatedAt: '2026-12-23T10:00:00Z',
};

const listOf = (items) => [200, { items, page: 1, limit: 10, total: items.length }];

beforeEach(() => localStorage.clear());
afterEach(() => {
  localStorage.clear();
});

describe('projects list', () => {
  it('shows the projects after a skeleton, each linked to its page', async () => {
    mockApi({ ...signedInRoutes, 'GET /api/projects': listOf([PROJECT]) });
    renderPage(<ProjectsPage />);

    expect(await screen.findByRole('link', { name: 'Storefront' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Storefront' }).getAttribute('href')).toBe(
      '/projects/p1',
    );
    expect(screen.getByText('Web shop')).toBeTruthy();
  });

  it('shows an empty state when there are no projects', async () => {
    mockApi({ ...signedInRoutes, 'GET /api/projects': listOf([]) });
    renderPage(<ProjectsPage />);
    expect(await screen.findByText('No projects yet')).toBeTruthy();
  });

  it('shows an error with a retry that loads the list again', async () => {
    let attempts = 0;
    mockApi({
      ...signedInRoutes,
      'GET /api/projects': () => {
        attempts += 1;
        return attempts === 1
          ? [500, { error: { code: 'INTERNAL_ERROR', message: 'boom' } }]
          : listOf([PROJECT]);
      },
    });
    renderPage(<ProjectsPage />);

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toMatch(/server had a problem/);
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('link', { name: 'Storefront' })).toBeTruthy();
  });
});

describe('create, edit and delete', () => {
  it('creates a project and reloads the list', async () => {
    let created = false;
    const { calls } = mockApi({
      ...signedInRoutes,
      'GET /api/projects': () => listOf(created ? [PROJECT] : []),
      'POST /api/projects': () => {
        created = true;
        return [201, { project: PROJECT }];
      },
    });
    renderPage(<ProjectsPage />);
    await screen.findByText('No projects yet');

    fireEvent.change(screen.getByLabelText('Name'), { target: { value: ' Storefront ' } });
    fireEvent.change(screen.getByLabelText(/Description/), { target: { value: 'Web shop' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create project' }));

    expect(await screen.findByText('Created Storefront.')).toBeTruthy();
    const post = calls.find((c) => c.key === 'POST /api/projects');
    expect(JSON.parse(post.init.body)).toEqual({ name: 'Storefront', description: 'Web shop' });
  });

  it('refuses a blank name without sending a request', async () => {
    const { calls } = mockApi({ ...signedInRoutes, 'GET /api/projects': listOf([]) });
    renderPage(<ProjectsPage />);
    await screen.findByText('No projects yet');

    fireEvent.click(screen.getByRole('button', { name: 'Create project' }));

    expect((await screen.findByRole('alert')).textContent).toBe('Enter a name for the project.');
    expect(calls.some((c) => c.key === 'POST /api/projects')).toBe(false);
  });

  it('edits a project and shows the conflict message when the name is taken', async () => {
    mockApi({
      ...signedInRoutes,
      'GET /api/projects': listOf([PROJECT]),
      'PATCH /api/projects/p1': [
        409,
        { error: { code: 'CONFLICT', message: 'A project with this name already exists' } },
      ],
    });
    renderPage(<ProjectsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /Edit Storefront/ }));

    fireEvent.change(screen.getByDisplayValue('Storefront'), { target: { value: 'Other' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));

    expect((await screen.findByRole('alert')).textContent).toBe(
      'A project with this name already exists',
    );
  });

  it('cancels a delete without calling the server', async () => {
    const { calls } = mockApi({ ...signedInRoutes, 'GET /api/projects': listOf([PROJECT]) });
    renderPage(<ProjectsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /Delete Storefront/ }));

    expect(screen.getByRole('alertdialog', { name: 'Delete Storefront?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(calls.some((c) => c.key.startsWith('DELETE'))).toBe(false);
  });

  it('deletes after confirmation and reports it', async () => {
    let deleted = false;
    const { calls } = mockApi({
      ...signedInRoutes,
      'GET /api/projects': () => listOf(deleted ? [] : [PROJECT]),
      'DELETE /api/projects/p1': () => {
        deleted = true;
        return [204, null];
      },
    });
    renderPage(<ProjectsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /Delete Storefront/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete project' }));

    expect(await screen.findByText('Deleted Storefront.')).toBeTruthy();
    expect(calls.some((c) => c.key === 'DELETE /api/projects/p1')).toBe(true);
  });

  it('says so when the project was already deleted elsewhere', async () => {
    mockApi({
      ...signedInRoutes,
      'GET /api/projects': listOf([PROJECT]),
      'DELETE /api/projects/p1': [
        404,
        { error: { code: 'NOT_FOUND', message: 'Project not found' } },
      ],
    });
    renderPage(<ProjectsPage />);
    fireEvent.click(await screen.findByRole('button', { name: /Delete Storefront/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete project' }));

    expect((await screen.findByRole('alert')).textContent).toMatch(/was not found/);
  });
});
