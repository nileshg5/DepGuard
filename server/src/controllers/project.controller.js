import * as projectService from '../services/project.service.js';
import { toProject } from '../utils/serializers.js';

export async function createProject(req, res) {
  const project = await projectService.createProject(req.user.id, req.validated.body);
  res.status(201).json({ project: toProject(project) });
}

export async function listProjects(req, res) {
  const { items, page, limit, total } = await projectService.listProjects(
    req.user.id,
    req.validated.query,
  );
  res.json({ items: items.map(toProject), page, limit, total });
}

export async function getProject(req, res) {
  const project = await projectService.getProject(req.user.id, req.validated.params.id);
  res.json({ project: toProject(project) });
}

export async function updateProject(req, res) {
  const project = await projectService.updateProject(
    req.user.id,
    req.validated.params.id,
    req.validated.body,
  );
  res.json({ project: toProject(project) });
}

export async function deleteProject(req, res) {
  await projectService.deleteProject(req.user.id, req.validated.params.id);
  res.status(204).end();
}
