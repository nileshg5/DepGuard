import { Finding } from '../../models/finding.model.js';
import { Scan } from '../../models/scan.model.js';

// Findings go first so no finding is left pointing at a deleted scan.
export async function deleteScansForUpload(uploadId) {
  await Finding.deleteMany({ upload: uploadId });
  await Scan.deleteMany({ upload: uploadId });
}

export async function deleteScansForProject(projectId) {
  await Finding.deleteMany({ project: projectId });
  await Scan.deleteMany({ project: projectId });
}
