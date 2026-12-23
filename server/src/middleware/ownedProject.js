import { getProject } from '../services/project.service.js';

export async function requireOwnedProject(req, res, next) {
  await getProject(req.user.id, req.validated.params.projectId);
  next();
}
