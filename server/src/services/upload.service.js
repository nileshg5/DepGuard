import { Upload } from '../models/upload.model.js';
import { AppError } from '../utils/AppError.js';
import { deleteScansForUpload } from './scan/scan.cleanup.js';

const DEFAULT_PAGE_SIZE = 20;
const SUMMARY_EXCLUDED_FIELDS = '-dependencies -skipped';

const notFound = () => new AppError(404, 'NOT_FOUND', 'Upload not found');

export function createUpload({ projectId, ownerId, parsed }) {
  return Upload.create({
    project: projectId,
    owner: ownerId,
    sourceType: parsed.sourceType,
    approximate: parsed.approximate,
    dependencies: parsed.dependencies,
    skipped: parsed.skipped,
    counts: parsed.counts,
  });
}

export async function listUploads(ownerId, projectId, { page = 1, limit = DEFAULT_PAGE_SIZE }) {
  const filter = { owner: ownerId, project: projectId };
  const [items, total] = await Promise.all([
    Upload.find(filter)
      .select(SUMMARY_EXCLUDED_FIELDS)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Upload.countDocuments(filter),
  ]);
  return { items, page, limit, total };
}

export async function getUpload(ownerId, projectId, uploadId) {
  const upload = await Upload.findOne({ _id: uploadId, owner: ownerId, project: projectId });
  if (!upload) throw notFound();
  return upload;
}

export async function deleteUpload(ownerId, projectId, uploadId) {
  const upload = await Upload.findOneAndDelete({
    _id: uploadId,
    owner: ownerId,
    project: projectId,
  });
  if (!upload) throw notFound();
  await deleteScansForUpload(upload.id);
}

export function deleteUploadsForProject(projectId) {
  return Upload.deleteMany({ project: projectId });
}
