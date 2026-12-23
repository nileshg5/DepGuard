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

export function toProject(project) {
  return {
    id: project.id,
    name: project.name,
    description: project.description ?? null,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}
