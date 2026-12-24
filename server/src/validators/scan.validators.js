import { z } from 'zod';
import { objectIdSchema, paginationQuerySchema } from './common.validators.js';
import { TRIAGE_STATUSES } from '../models/triage.model.js';

export const SEVERITY_LEVELS = ['critical', 'high', 'medium', 'low', 'unknown'];

export const scanParamsSchema = z.strictObject({
  projectId: objectIdSchema,
  scanId: objectIdSchema,
});

export const scanListParamsSchema = z.strictObject({ projectId: objectIdSchema });

export const findingParamsSchema = z.strictObject({
  projectId: objectIdSchema,
  scanId: objectIdSchema,
  findingId: objectIdSchema,
});

export const findingsQuerySchema = paginationQuerySchema.extend({
  severity: z.enum(SEVERITY_LEVELS).optional(),
  type: z.enum(['vulnerability', 'signal']).optional(),
  status: z.enum(TRIAGE_STATUSES).optional(),
});

// Shared by the single and bulk triage routes. A reason is required for "ignored" and
// refused for any other status, so a stored reason always means "ignored".
const decisionShape = {
  status: z.enum(TRIAGE_STATUSES),
  reason: z.string().trim().min(3).max(200).optional(),
  note: z.string().trim().max(500).optional(),
};

function refineDecision(value, ctx) {
  if (value.status === 'ignored' && value.reason === undefined) {
    ctx.addIssue({ code: 'custom', path: ['reason'], message: 'A reason is required to ignore' });
  }
  if (value.status !== 'ignored' && value.reason !== undefined) {
    ctx.addIssue({
      code: 'custom',
      path: ['reason'],
      message: 'A reason is only allowed when status is ignored',
    });
  }
}

export const findingTriageBodySchema = z.strictObject(decisionShape).superRefine(refineDecision);

export const bulkTriageBodySchema = z
  .strictObject({
    findingIds: z.array(objectIdSchema).min(1).max(100),
    ...decisionShape,
  })
  .superRefine((value, ctx) => {
    refineDecision(value, ctx);
    if (new Set(value.findingIds).size !== value.findingIds.length) {
      ctx.addIssue({ code: 'custom', path: ['findingIds'], message: 'Finding ids must be unique' });
    }
  });
