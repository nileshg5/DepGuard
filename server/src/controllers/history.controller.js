import * as historyService from '../services/scan/history.service.js';

export async function listHistory(req, res) {
  const items = await historyService.listHistory(
    req.user.id,
    req.validated.params.projectId,
    req.validated.query,
  );
  res.json({ items });
}
