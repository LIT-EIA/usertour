-- CreateEnum
CREATE TYPE "LockState" AS ENUM ('NONE', 'SOFT', 'MFA_SOFT', 'HARD');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "failedLoginCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "passwordResetCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "failedMfaCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "mfaCodeSentCount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "lockState" "LockState" NOT NULL DEFAULT 'NONE',
ADD COLUMN     "lockedAt" TIMESTAMPTZ(6),
ADD COLUMN     "mfaCodeHash" TEXT,
ADD COLUMN     "mfaCodeExpiresAt" TIMESTAMPTZ(6);
