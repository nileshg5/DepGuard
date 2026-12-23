export function toPublicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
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
