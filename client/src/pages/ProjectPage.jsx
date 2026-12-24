import { useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  createScan,
  deleteUpload,
  getHistory,
  getProject,
  listUploads,
  uploadFiles,
} from '../api/endpoints.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { ScanHistory } from '../components/project/ScanHistory.jsx';
import { UploadList } from '../components/project/UploadList.jsx';
import { UploadPanel } from '../components/upload/UploadPanel.jsx';
import { ScanStatus } from '../components/scan/ScanStatus.jsx';
import { ConfirmDialog } from '../components/ui/ConfirmDialog.jsx';
import { Skeleton, SkeletonHandoff } from '../components/ui/Skeleton.jsx';
import { ErrorState } from '../components/ui/StateViews.jsx';
import { useAsyncData } from '../hooks/useAsyncData.js';
import { messageFor } from '../lib/errors.js';

const UPLOAD_LIMIT = 10;

export default function ProjectPage() {
  const { projectId } = useParams();
  const { token } = useAuth();

  const project = useAsyncData(
    () => getProject(token, projectId).then((data) => data.project),
    [token, projectId],
  );
  const [uploadPage, setUploadPage] = useState(1);
  const uploads = useAsyncData(
    () => listUploads(token, projectId, { page: uploadPage, limit: UPLOAD_LIMIT }),
    [token, projectId, uploadPage],
  );
  const history = useAsyncData(
    () => getHistory(token, projectId, { limit: 50 }),
    [token, projectId],
  );

  const [scanningId, setScanningId] = useState(null);
  const [confirming, setConfirming] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState(null);
  const [actionError, setActionError] = useState(null);
  const busy = scanningId !== null || deleting;

  async function handleUpload(files) {
    const data = await uploadFiles(token, projectId, files);
    setActionError(null);
    setNotice(null);
    setUploadPage(1);
    uploads.reload();
    return data;
  }

  async function handleScan(upload) {
    setScanningId(upload.id);
    setActionError(null);
    setNotice(null);
    try {
      const data = await createScan(token, projectId, upload.id);
      setNotice(data.scan);
      history.reload();
    } catch (err) {
      setActionError(messageFor(err, { context: 'scan' }));
    } finally {
      setScanningId(null);
    }
  }

  async function handleDelete() {
    const upload = confirming;
    setDeleting(true);
    try {
      await deleteUpload(token, projectId, upload.id);
      setConfirming(null);
      setNotice({ deleted: true });
      const isLastOnPage = uploads.data?.items.length === 1 && uploadPage > 1;
      if (isLastOnPage) setUploadPage(uploadPage - 1);
      else uploads.reload();
      history.reload();
    } catch (err) {
      setConfirming(null);
      setActionError(messageFor(err));
      uploads.reload();
    } finally {
      setDeleting(false);
    }
  }

  if (project.error) {
    return (
      <div className="space-y-4">
        <Link to="/projects" className="text-sm underline underline-offset-2">
          Back to projects
        </Link>
        <ErrorState message={messageFor(project.error)} onRetry={project.reload} />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <Link to="/projects" className="text-sm underline underline-offset-2">
          Back to projects
        </Link>
        <SkeletonHandoff
          loading={project.loading}
          skeleton={<Skeleton lines={1} className="w-1/3" />}
        >
          <h1 className="text-xl font-semibold">{project.data?.name}</h1>
          {project.data?.description && (
            <p className="text-sm text-slate-600">{project.data.description}</p>
          )}
        </SkeletonHandoff>
      </div>

      <section aria-labelledby="upload-heading" className="space-y-3">
        <h2 id="upload-heading" className="text-lg font-medium">
          Upload
        </h2>
        <UploadPanel onUpload={handleUpload} />
      </section>

      {notice && !notice.deleted && (
        <p role="status" className="rounded bg-slate-100 p-3 text-sm">
          Scan finished: <ScanStatus status={notice.status} />.{' '}
          <Link
            to={`/projects/${projectId}/scans/${notice.id}`}
            className="underline underline-offset-2"
          >
            View the scan
          </Link>
        </p>
      )}
      {notice?.deleted && (
        <p role="status" className="rounded bg-slate-100 p-3 text-sm">
          Upload deleted. Its scans were deleted with it.
        </p>
      )}
      {actionError && (
        <p role="alert" className="rounded bg-red-50 p-3 text-sm text-red-800">
          {actionError}
        </p>
      )}

      <section aria-labelledby="uploads-heading" className="space-y-3">
        <h2 id="uploads-heading" className="text-lg font-medium">
          Uploads
        </h2>
        {uploads.error ? (
          <ErrorState message={messageFor(uploads.error)} onRetry={uploads.reload} />
        ) : (
          <SkeletonHandoff loading={uploads.loading} skeleton={<Skeleton lines={3} />}>
            <UploadList
              items={uploads.data?.items ?? []}
              total={uploads.data?.total ?? 0}
              page={uploadPage}
              limit={UPLOAD_LIMIT}
              onPageChange={setUploadPage}
              onScan={handleScan}
              onDelete={setConfirming}
              scanningId={scanningId}
              busy={busy}
            />
          </SkeletonHandoff>
        )}
      </section>

      <section aria-labelledby="history-heading" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 id="history-heading" className="text-lg font-medium">
            Scan history
          </h2>
          <Link
            to={`/projects/${projectId}/compare`}
            className="text-sm underline underline-offset-2"
          >
            Compare two scans
          </Link>
        </div>
        {history.error ? (
          <ErrorState message={messageFor(history.error)} onRetry={history.reload} />
        ) : (
          <SkeletonHandoff loading={history.loading} skeleton={<Skeleton lines={4} />}>
            <div className="rounded-lg bg-white p-4 shadow-sm">
              <ScanHistory items={history.data?.items ?? []} projectId={projectId} />
            </div>
          </SkeletonHandoff>
        )}
      </section>

      <ConfirmDialog
        open={confirming !== null}
        title="Delete this upload?"
        message="Its scans and findings will be deleted too. This cannot be undone."
        confirmLabel="Delete upload"
        busy={deleting}
        onCancel={() => setConfirming(null)}
        onConfirm={handleDelete}
      />
    </div>
  );
}
