export function toPublicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
  };
}

export function toUploadSummary(upload) {
  return {
    id: upload.id,
    projectId: upload.project.toString(),
    sourceType: upload.sourceType,
    approximate: upload.approximate,
    counts: upload.counts,
    createdAt: upload.createdAt,
  };
}

export function toUploadDetail(upload) {
  return {
    ...toUploadSummary(upload),
    dependencies: upload.dependencies.map((dep) => ({
      name: dep.name,
      version: dep.version,
      declaredRange: dep.declaredRange,
      direct: dep.direct,
      dev: dep.dev,
      optional: dep.optional,
      location: dep.location,
    })),
    skipped: upload.skipped.map((item) => ({
      name: item.name,
      spec: item.spec,
      reason: item.reason,
    })),
  };
}

export function toScanSummary(scan) {
  return {
    id: scan.id,
    projectId: scan.project.toString(),
    uploadId: scan.upload.toString(),
    status: scan.status,
    riskScore: scan.riskScore,
    approximate: scan.approximate,
    counts: scan.counts,
    coverage: scan.coverage.map((item) => ({
      check: item.check,
      status: item.status,
      notChecked: item.notChecked.map((entry) => ({
        name: entry.name,
        version: entry.version,
        reason: entry.reason,
      })),
    })),
    error: scan.error,
    startedAt: scan.startedAt,
    finishedAt: scan.finishedAt,
    createdAt: scan.createdAt,
  };
}

export function toFinding(finding) {
  return {
    id: finding.id,
    scanId: finding.scan.toString(),
    kind: finding.kind,
    signalKind: finding.signalKind,
    fingerprint: finding.fingerprint,
    packageName: finding.packageName,
    ecosystem: finding.ecosystem,
    versions: finding.versions,
    direct: finding.direct,
    dev: finding.dev,
    osvId: finding.osvId,
    aliases: finding.aliases,
    summary: finding.summary,
    detail: finding.detail,
    severity: finding.severity,
    severitySource: finding.severitySource,
    malicious: finding.malicious,
    fixedVersions: finding.fixedVersions,
    references: finding.references.map((ref) => ({ type: ref.type, url: ref.url })),
    score: finding.score,
    approximate: finding.approximate,
  };
}

export function toProject(project) {
  return {
    id: project.id,
    name: project.name,
    description: project.description ?? null,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}
