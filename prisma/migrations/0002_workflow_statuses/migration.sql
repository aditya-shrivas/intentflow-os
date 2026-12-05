-- Safe additive enum values for Phase 4 workflow states
ALTER TYPE "WorkflowStatus" ADD VALUE IF NOT EXISTS 'PARTIALLY_COMPLETED';
ALTER TYPE "WorkflowStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';
