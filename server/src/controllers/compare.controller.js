import * as compareService from '../services/scan/compare.service.js';

export async function compareScans(req, res) {
  const result = await compareService.compareScans(
    req.user.id,
    req.validated.params.projectId,
    req.validated.query.base,
    req.validated.query.head,
  );
  res.json(result);
}
