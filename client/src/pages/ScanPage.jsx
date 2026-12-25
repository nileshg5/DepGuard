import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { getScan, listFindings } from '../api/endpoints.js';
import { useAuth } from '../auth/AuthContext.jsx';
import { ApproximateNote } from '../components/scan/ApproximateNote.jsx';
import { BulkTriageBar } from '../components/scan/BulkTriageBar.jsx';
import { ExplainPanel } from '../components/scan/ExplainPanel.jsx';
import { ExportButtons } from '../components/scan/ExportButtons.jsx';
import { FindingDetails } from '../components/scan/FindingDetails.jsx';
import { FixAdvicePanel } from '../components/scan/FixAdvicePanel.jsx';
import { FindingsTable } from '../components/scan/FindingsTable.jsx';
import { ScanStatus } from '../components/scan/ScanStatus.jsx';
import { ScanSummary } from '../components/scan/ScanSummary.jsx';
import { ScanWarning } from '../components/scan/ScanWarning.jsx';
import { TriagePanel } from '../components/scan/TriagePanel.jsx';
import { Skeleton, SkeletonHandoff } from '../components/ui/Skeleton.jsx';
import { ErrorState } from '../components/ui/StateViews.jsx';
import { useAsyncData } from '../hooks/useAsyncData.js';
import { messageFor } from '../lib/errors.js';

const LIMIT = 20;
const NO_FILTERS = { severity: 'all', type: 'all', status: 'all' };

// 'all' means no filter; the API then gets no parameter for that field.
const param = (value) => (value === 'all' ? undefined : value);

export default function ScanPage() {
  const { projectId, scanId } = useParams();
  const { token } = useAuth();

  const scan = useAsyncData(
    () => getScan(token, projectId, scanId).then((data) => data.scan),
    [token, projectId, scanId],
  );

  const [filters, setFilters] = useState(NO_FILTERS);
  const [page, setPage] = useState(1);
  const findings = useAsyncData(
    () =>
      listFindings(token, projectId, scanId, {
        page,
        limit: LIMIT,
        severity: param(filters.severity),
        type: param(filters.type),
        status: param(filters.status),
      }),
    [token, projectId, scanId, page, filters],
  );

  const [selected, setSelected] = useState(null);
  const [checkedIds, setCheckedIds] = useState([]);
  const [bulkResult, setBulkResult] = useState(null);
  const detailsHeading = useRef(null);
  const focusDetails = useRef(false);

  // Keyboard users land on the details heading after choosing a finding.
  useEffect(() => {
    if (selected && focusDetails.current) {
      detailsHeading.current?.focus();
      focusDetails.current = false;
    }
  }, [selected]);

  function choose(finding) {
    focusDetails.current = true;
    setSelected(finding);
  }

  function changeFilters(next) {
    setFilters(next);
    setPage(1);
    setCheckedIds([]);
  }

  function toggleOne(id) {
    setCheckedIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));
  }

  function toggleAll(ids, checked) {
    setCheckedIds((current) =>
      checked ? [...new Set([...current, ...ids])] : current.filter((id) => !ids.includes(id)),
    );
  }

  // The server returns the saved finding; keep the open details in step with it.
  function onTriaged(finding) {
    setSelected((current) => ({ ...current, ...finding }));
    setBulkResult(null);
    findings.reload();
  }

  function onBulkDone(updated) {
    setCheckedIds([]);
    setSelected(null);
    setBulkResult(`Updated ${updated} finding${updated === 1 ? '' : 's'}.`);
    findings.reload();
  }

  if (scan.error) {
    return (
      <div className="space-y-4">
        <Link to={`/projects/${projectId}`} className="text-sm underline underline-offset-2">
          Back to project
        </Link>
        <ErrorState message={messageFor(scan.error)} onRetry={scan.reload} />
      </div>
    );
  }

  const data = scan.data;

  return (
    <div className="space-y-6">
      <Link to={`/projects/${projectId}`} className="text-sm underline underline-offset-2">
        Back to project
      </Link>

      <SkeletonHandoff loading={scan.loading} skeleton={<Skeleton lines={4} />}>
        {data && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-xl font-semibold">Scan result</h1>
              <ScanStatus status={data.status} />
              <span className="text-sm text-slate-600">
                {new Date(data.startedAt).toLocaleString()}
              </span>
              <div className="ml-auto">
                <ExportButtons projectId={projectId} scanId={scanId} />
              </div>
            </div>
            <ScanWarning scan={data} />
            <ApproximateNote approximate={data.approximate} />
            <ScanSummary scan={data} />
          </div>
        )}
      </SkeletonHandoff>

      {data && data.status !== 'failed' && (
        <section aria-labelledby="findings-heading" className="space-y-4">
          <h2 id="findings-heading" className="text-lg font-medium">
            Findings
          </h2>
          {findings.error ? (
            <ErrorState message={messageFor(findings.error)} onRetry={findings.reload} />
          ) : (
            <SkeletonHandoff loading={findings.loading} skeleton={<Skeleton lines={5} />}>
              <FindingsTable
                items={findings.data?.items ?? []}
                total={findings.data?.total ?? 0}
                page={page}
                limit={LIMIT}
                filters={filters}
                onFilterChange={changeFilters}
                onPageChange={setPage}
                onSelect={choose}
                selectedId={selected?.id}
                checkedIds={checkedIds}
                onToggle={toggleOne}
                onToggleAll={toggleAll}
              />
              {checkedIds.length > 0 && (
                <BulkTriageBar projectId={projectId} findingIds={checkedIds} onDone={onBulkDone} />
              )}
              {bulkResult && (
                <p role="status" className="text-sm">
                  {bulkResult}
                </p>
              )}
            </SkeletonHandoff>
          )}
        </section>
      )}

      {data && data.status !== 'failed' && <FixAdvicePanel projectId={projectId} scanId={scanId} />}

      {selected && (
        <section aria-label="Finding details">
          <div className="space-y-4">
            <FindingDetails finding={selected} headingRef={detailsHeading} />
            <TriagePanel
              projectId={projectId}
              scanId={scanId}
              finding={selected}
              onSaved={onTriaged}
            />
            {selected.kind === 'vulnerability' && (
              <ExplainPanel projectId={projectId} scanId={scanId} finding={selected} />
            )}
          </div>
        </section>
      )}
    </div>
  );
}
