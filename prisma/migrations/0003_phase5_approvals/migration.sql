-- Safe additive enum values and columns for Phase 5 HITL Approvals & What-If Previews
ALTER TYPE "ApprovalStatus" ADD VALUE IF NOT EXISTS 'EXPIRED';
ALTER TYPE "ApprovalStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';

ALTER TABLE "Approval" ADD COLUMN IF NOT EXISTS "stepKey" TEXT;
ALTER TABLE "Approval" ADD COLUMN IF NOT EXISTS "whatIfPreviewJson" JSONB;
ALTER TABLE "Approval" ADD COLUMN IF NOT EXISTS "actionParamsJson" JSONB;
ALTER TABLE "Approval" ADD COLUMN IF NOT EXISTS "affectedRecordIds" JSONB;
ALTER TABLE "Approval" ADD COLUMN IF NOT EXISTS "estimatedCostPaise" INTEGER;
ALTER TABLE "Approval" ADD COLUMN IF NOT EXISTS "approvalReason" TEXT;
ALTER TABLE "Approval" ADD COLUMN IF NOT EXISTS "parameterHash" TEXT;
ALTER TABLE "Approval" ADD COLUMN IF NOT EXISTS "decidedAt" TIMESTAMP(3);
ALTER TABLE "Approval" ADD COLUMN IF NOT EXISTS "expiresAt" TIMESTAMP(3);
