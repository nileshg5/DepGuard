import { Project } from '../models/project.model.js';
import { AppError } from '../utils/AppError.js';
import { deleteScansForProject } from './scan/scan.cleanup.js';
import { deleteUploadsForProject } from './upload.service.js';

const DEFAULT_PAGE_SIZE = 20;

const notFound = () => new AppError(404, 'NOT_FOUND', 'Project not found');

export function createProject(ownerId, data) {
  return Project.create({ ...data, owner: ownerId });
}

export async function listProjects(ownerId, { page = 1, limit = DEFAULT_PAGE_SIZE }) {
  const filter = { owner: ownerId };
  const [items, total] = await Promise.all([
    Project.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Project.countDocuments(filter),
  ]);
  return { items, page, limit, total };
}

export async function getProject(ownerId, projectId) {
  const project = await Project.findOne({ _id: projectId, owner: ownerId });
  if (!project) throw notFound();
  return project;
}

export async function updateProject(ownerId, projectId, data) {
  const project = await Project.findOneAndUpdate(
    { _id: projectId, owner: ownerId },
    { $set: data },
    { returnDocument: 'after', runValidators: true },
  );
  if (!project) throw notFound();
  return project;
}

export async function deleteProject(ownerId, projectId) {
  const project = await Project.findOneAndDelete({ _id: projectId, owner: ownerId });
  if (!project) throw notFound();
  await deleteScansForProject(project.id);
  await deleteUploadsForProject(project.id);
}
