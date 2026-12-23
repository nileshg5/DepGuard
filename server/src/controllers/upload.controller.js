import * as uploadService from '../services/upload.service.js';
import { parseUploadFiles } from '../services/parsers/index.js';
import { toUploadDetail, toUploadSummary } from '../utils/serializers.js';

export async function createUpload(req, res) {
  const files = req.files ?? {};
  const parsed = parseUploadFiles({
    packageJson: files.packageJson?.[0]?.buffer,
    packageLock: files.packageLock?.[0]?.buffer,
  });
  const upload = await uploadService.createUpload({
    projectId: req.validated.params.projectId,
    ownerId: req.user.id,
    parsed,
  });
  res.status(201).json({ upload: toUploadDetail(upload) });
}

export async function listUploads(req, res) {
  const { items, page, limit, total } = await uploadService.listUploads(
    req.user.id,
    req.validated.params.projectId,
    req.validated.query,
  );
  res.json({ items: items.map(toUploadSummary), page, limit, total });
}

export async function getUpload(req, res) {
  const upload = await uploadService.getUpload(
    req.user.id,
    req.validated.params.projectId,
    req.validated.params.uploadId,
  );
  res.json({ upload: toUploadDetail(upload) });
}

export async function deleteUpload(req, res) {
  await uploadService.deleteUpload(
    req.user.id,
    req.validated.params.projectId,
    req.validated.params.uploadId,
  );
  res.status(204).end();
}
