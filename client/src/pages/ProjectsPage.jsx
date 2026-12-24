import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { createProject, deleteProject, listProjects, updateProject } from '../api/endpoints.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { ProjectEditor } from '../components/projects/ProjectEditor.jsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.jsx';
import { EmptyState, ErrorState } from '../components/ui/StateViews.jsx';
import { Pagination } from '../components/ui/Pagination.jsx';
import { Skeleton, SkeletonHandoff } from '../components/ui/Skeleton.jsx';
import { useAsyncData } from '../hooks/useAsyncData.js';
import { messageFor } from '../lib/errors.js';

const LIMIT = 10;

export default function ProjectsPage() {
  const { token } = useAuth();
  const [params, setParams] = useSearchParams();
  const page = Math.max(1, Number(params.get('page')) || 1);
  const list = useAsyncData(() => listProjects(token, { page, limit: LIMIT }), [token, page]);

  const [editingId, setEditingId] = useState(null);
  const [confirming, setConfirming] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState(null);
  const [actionError, setActionError] = useState(null);

  function goToPage(next) {
    setParams(next > 1 ? { page: String(next) } : {});
  }

  async function handleCreate(values) {
    await createProject(token, values);
    setNotice(`Created ${values.name}.`);
    setActionError(null);
    list.reload();
  }

  async function handleUpdate(project, values) {
    await updateProject(token, project.id, values);
    setEditingId(null);
    setNotice(`Saved ${values.name}.`);
    setActionError(null);
    list.reload();
  }

  async function handleDelete() {
    const project = confirming;
    setDeleting(true);
    try {
      await deleteProject(token, project.id);
      setConfirming(null);
      setNotice(`Deleted ${project.name}.`);
      setActionError(null);
      const isLastOnPage = list.data?.items.length === 1 && page > 1;
      if (isLastOnPage) goToPage(page - 1);
      else list.reload();
    } catch (err) {
      setConfirming(null);
      setActionError(messageFor(err));
      list.reload();
    } finally {
      setDeleting(false);
    }
  }

  const items = list.data?.items ?? [];

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">Projects</h1>

      <section aria-labelledby="new-project" className="rounded-lg bg-white p-4 shadow-sm">
        <h2 id="new-project" className="font-medium">
          New project
        </h2>
        <div className="mt-3">
          <ProjectEditor
            idPrefix="create-project"
            submitLabel="Create project"
            busyLabel="Creating..."
            onSubmit={handleCreate}
          />
        </div>
      </section>

      {notice && (
        <p role="status" className="rounded bg-green-50 p-3 text-sm text-green-900">
          {notice}
        </p>
      )}
      {actionError && (
        <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-900">
          {actionError}
        </p>
      )}

      <section aria-labelledby="your-projects">
        <h2 id="your-projects" className="mb-3 font-medium">
          Your projects
        </h2>

        {list.error && !list.data && (
          <ErrorState message={messageFor(list.error)} onRetry={list.reload} />
        )}

        {!list.error && (
          <SkeletonHandoff loading={list.loading && !list.data} skeleton={<Skeleton lines={4} />}>
            {items.length === 0 && page === 1 ? (
              <EmptyState title="No projects yet">
                Create one above, then upload a package.json or package-lock.json to scan.
              </EmptyState>
            ) : (
              <ul className="space-y-3">
                {items.map((project) => (
                  <li key={project.id} className="rounded-lg bg-white p-4 shadow-sm">
                    {editingId === project.id ? (
                      <ProjectEditor
                        idPrefix={`edit-${project.id}`}
                        initialName={project.name}
                        initialDescription={project.description}
                        submitLabel="Save changes"
                        busyLabel="Saving..."
                        onSubmit={(values) => handleUpdate(project, values)}
                        onCancel={() => setEditingId(null)}
                      />
                    ) : (
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="min-w-0">
                          <Link
                            to={`/projects/${project.id}`}
                            className="font-medium text-slate-900 underline"
                          >
                            {project.name}
                          </Link>
                          {project.description && (
                            <p className="mt-1 text-sm text-slate-600">{project.description}</p>
                          )}
                          <p className="mt-1 text-xs text-slate-500">
                            Created {new Date(project.createdAt).toLocaleDateString()}
                          </p>
                        </div>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId(project.id)}
                            aria-label={`Edit ${project.name}`}
                            className="rounded border border-slate-300 bg-white px-3 py-1 text-sm"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirming(project)}
                            aria-label={`Delete ${project.name}`}
                            className="rounded border border-red-300 bg-white px-3 py-1 text-sm text-red-800"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {list.data && list.data.total > LIMIT && (
              <Pagination
                page={page}
                limit={LIMIT}
                total={list.data.total}
                onPageChange={goToPage}
                disabled={list.loading}
              />
            )}
          </SkeletonHandoff>
        )}
      </section>

      <ConfirmDialog
        open={Boolean(confirming)}
        title={`Delete ${confirming?.name ?? 'project'}?`}
        message="This removes the project, its uploads, its scans and its triage decisions. This cannot be undone."
        confirmLabel="Delete project"
        busy={deleting}
        onCancel={() => setConfirming(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
