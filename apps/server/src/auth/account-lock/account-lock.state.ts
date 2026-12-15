import { LockState } from '@prisma/client';

/**
 * Pure state machine for account lockout and email-code MFA.
 *
 * It decides what an event does to a user's lock state and counters, without touching the
 * database. `AccountLockService` applies the resulting patch atomically (compare-and-swap on the
 * snapshot that was read), so parallel attempts are serialized.
 *
 * See docs/specs/account-lockout-mfa.md for the rules referenced below.
 */

/** Wrong passwords before a soft-lock (rule 1). */
export const MAX_FAILED_LOGINS = 3;
/**
 * Reset requests (emails sent) without a completed reset. The next request, the 4th, hard-locks
 * (rule 4).
 */
export const MAX_PASSWORD_RESETS = 3;
/** Wrong MFA codes before the wrong-code lock, `MFA_SOFT` (rule 10). */
export const MAX_FAILED_MFA = 3;
/**
 * MFA codes sent before the request lock, `MFA_REQUEST` (rule 10). It only stops new codes: the
 * last code sent can still be entered until it expires.
 */
export const MAX_MFA_CODES_SENT = 3;
/** Lifetime of an MFA code and of the MFA challenge token (rule 9). */
export const MFA_CODE_TTL_MS = 15 * 60 * 1000;
/** How long "Remember this device" skips the MFA code on a browser (rule 12). */
export const MFA_TRUSTED_DEVICE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface LockSnapshot {
  lockState: LockState;
  lockedAt: Date | null;
  failedLoginCount: number;
  passwordResetCount: number;
  failedMfaCount: number;
  mfaCodeSentCount: number;
  mfaCodeHash: string | null;
  mfaCodeExpiresAt: Date | null;
}

export type LockEvent =
  /** Password login with a wrong password. */
  | { type: 'PASSWORD_FAILED' }
  /** Password login with the correct password. */
  | { type: 'PASSWORD_OK'; mfaEnabled: boolean }
  /** "Resend code" during the MFA step. */
  | { type: 'MFA_RESEND' }
  /** MFA code submitted; the caller compares the HMAC and passes the result. */
  | { type: 'MFA_SUBMIT'; codeMatches: boolean }
  /** Forgot Password request. */
  | { type: 'RESET_REQUESTED' }
  /** Password reset by code completed. */
  | { type: 'RESET_COMPLETED' }
  /** Unlock by a tenant Admin or Super Admin. */
  | { type: 'ADMIN_UNLOCK' }
  /** OAuth (GitHub/Google) login. */
  | { type: 'OAUTH_LOGIN' };

export type LockOutcome =
  /** The action may proceed (log in, complete the reset, unlock). */
  | 'ALLOWED'
  /** The action is refused. Callers must answer with a generic error. */
  | 'REFUSED'
  /** A new MFA code must be generated; its hash and expiry go into the patch. */
  | 'ISSUE_MFA_CODE'
  /** A reset email may be sent. */
  | 'SEND_RESET_EMAIL';

/** Notifications to send to the user. Email sending doesn't exist yet: they are logged. */
export type LockNotice =
  | 'LOCKED'
  | 'MFA_LOCKED'
  | 'MFA_REQUEST_LOCKED'
  | 'HARD_LOCKED'
  | 'UNLOCKED';

export interface LockTransition {
  outcome: LockOutcome;
  /** Fields to write. Empty means no change. */
  patch: Partial<LockSnapshot>;
  notices: LockNotice[];
  /** Delete every outstanding reset code (entering hard-lock, rule 6). */
  invalidateResetCodes: boolean;
  /** Forget every remembered MFA device (completed reset or unlock, rule 12). */
  forgetTrustedDevices: boolean;
}

const result = (
  outcome: LockOutcome,
  patch: Partial<LockSnapshot> = {},
  notices: LockNotice[] = [],
  invalidateResetCodes = false,
  forgetTrustedDevices = false,
): LockTransition => ({ outcome, patch, notices, invalidateResetCodes, forgetTrustedDevices });

const CLEARED_MFA_CODE = { mfaCodeHash: null, mfaCodeExpiresAt: null } as const;

const ALL_CLEARED: Partial<LockSnapshot> = {
  lockState: LockState.NONE,
  lockedAt: null,
  failedLoginCount: 0,
  passwordResetCount: 0,
  failedMfaCount: 0,
  mfaCodeSentCount: 0,
  ...CLEARED_MFA_CODE,
};

/** Wrong-code lock: the current code is invalidated (rule 10). */
const mfaSoftLock = (now: Date): LockTransition =>
  result('REFUSED', { lockState: LockState.MFA_SOFT, lockedAt: now, ...CLEARED_MFA_CODE }, [
    'MFA_LOCKED',
  ]);

/**
 * Request lock: no new code is sent, but the current one stays valid until it expires
 * (rule 10). `extra` lets the caller also clear an expired code.
 */
const mfaRequestLock = (now: Date, extra: Partial<LockSnapshot> = {}): LockTransition =>
  result('REFUSED', { lockState: LockState.MFA_REQUEST, lockedAt: now, ...extra }, [
    'MFA_REQUEST_LOCKED',
  ]);

/** Send a code if the send limit allows it, otherwise request-lock (rule 10). */
const issueMfaCode = (state: LockSnapshot, now: Date): LockTransition => {
  if (state.mfaCodeSentCount >= MAX_MFA_CODES_SENT) {
    return mfaRequestLock(now);
  }
  return result('ISSUE_MFA_CODE', { mfaCodeSentCount: state.mfaCodeSentCount + 1 });
};

export function transition(state: LockSnapshot, event: LockEvent, now: Date): LockTransition {
  const { lockState } = state;
  const isHardLocked = lockState === LockState.HARD;
  const isUnlocked = lockState === LockState.NONE;
  const isRequestLocked = lockState === LockState.MFA_REQUEST;

  switch (event.type) {
    case 'PASSWORD_FAILED': {
      // Rule 1. Once locked, further failures change nothing.
      if (!isUnlocked) {
        return result('REFUSED');
      }
      const failedLoginCount = state.failedLoginCount + 1;
      if (failedLoginCount >= MAX_FAILED_LOGINS) {
        return result('REFUSED', { failedLoginCount, lockState: LockState.SOFT, lockedAt: now }, [
          'LOCKED',
        ]);
      }
      return result('REFUSED', { failedLoginCount });
    }

    case 'PASSWORD_OK': {
      // Rules 2 and 6: refused while locked, even with the correct password.
      if (!isUnlocked) {
        return result('REFUSED');
      }
      if (event.mfaEnabled) {
        // Rule 9: password OK is only the first step; counters reset after the code.
        return issueMfaCode(state, now);
      }
      // Rule 3.
      return result('ALLOWED', { failedLoginCount: 0, failedMfaCount: 0 });
    }

    case 'MFA_RESEND': {
      if (!isUnlocked) {
        return result('REFUSED');
      }
      return issueMfaCode(state, now);
    }

    case 'MFA_SUBMIT': {
      // The request lock doesn't stop the code already sent from being entered (rule 10).
      const canSubmit = isUnlocked || isRequestLocked;
      if (!canSubmit || !state.mfaCodeHash || !state.mfaCodeExpiresAt) {
        return result('REFUSED');
      }
      if (state.mfaCodeExpiresAt.getTime() <= now.getTime()) {
        // The last allowed code expired without a successful login: request lock (rule 10).
        if (isUnlocked && state.mfaCodeSentCount >= MAX_MFA_CODES_SENT) {
          return mfaRequestLock(now, CLEARED_MFA_CODE);
        }
        return result('REFUSED', { ...CLEARED_MFA_CODE });
      }
      if (!event.codeMatches) {
        const failedMfaCount = state.failedMfaCount + 1;
        if (failedMfaCount >= MAX_FAILED_MFA) {
          const lock = mfaSoftLock(now);
          return { ...lock, patch: { ...lock.patch, failedMfaCount } };
        }
        return result('REFUSED', { failedMfaCount });
      }
      // Rules 3 and 10: a successful login resets the counters, consumes the code and lifts a
      // request lock.
      return result('ALLOWED', {
        lockState: LockState.NONE,
        lockedAt: null,
        failedLoginCount: 0,
        failedMfaCount: 0,
        mfaCodeSentCount: 0,
        ...CLEARED_MFA_CODE,
      });
    }

    case 'RESET_REQUESTED': {
      // Rule 6: refused while hard-locked (silently, see the security constraints).
      if (isHardLocked) {
        return result('REFUSED');
      }
      // Rule 4: counted whether or not the account is soft-locked.
      const passwordResetCount = state.passwordResetCount + 1;
      if (state.passwordResetCount >= MAX_PASSWORD_RESETS) {
        // The 4th request hard-locks. Entering hard-lock invalidates the outstanding reset codes,
        // so no email is sent for it.
        return result(
          'REFUSED',
          { passwordResetCount, lockState: LockState.HARD, lockedAt: now, ...CLEARED_MFA_CODE },
          ['HARD_LOCKED'],
          true,
        );
      }
      return result('SEND_RESET_EMAIL', { passwordResetCount });
    }

    case 'RESET_COMPLETED': {
      // Rule 6: a completed reset never clears a hard-lock.
      if (isHardLocked) {
        return result('REFUSED');
      }
      // Rule 5: clears every counter and soft-lock. Rule 12: remembered devices are forgotten.
      return result('ALLOWED', ALL_CLEARED, isUnlocked ? [] : ['UNLOCKED'], false, true);
    }

    case 'ADMIN_UNLOCK': {
      // Rule 7: the only way out of a hard-lock; clears everything, remembered devices included.
      return result('ALLOWED', ALL_CLEARED, isUnlocked ? [] : ['UNLOCKED'], false, true);
    }

    case 'OAUTH_LOGIN': {
      // Refused when hard-locked, not affected by soft-locks.
      return isHardLocked ? result('REFUSED') : result('ALLOWED');
    }
  }
}
