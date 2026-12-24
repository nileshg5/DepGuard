import * as fixService from '../services/scan/fix.service.js';

export async function getFixAdvice(req, res) {
  const advice = await fixService.getFixAdvice(
    req.user.id,
    req.validated.params.projectId,
    req.validated.params.scanId,
  );
  res.json(advice);
}
