-- Separate lock for too many MFA codes requested (MFA_SOFT is now only for wrong codes)
ALTER TYPE "LockState" ADD VALUE 'MFA_REQUEST';
