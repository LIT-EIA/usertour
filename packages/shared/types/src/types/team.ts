export type TeamMember = {
  inviteId?: string;
  userId?: string;
  name: string;
  email: string;
  role: TeamMemberRole;
  createdAt: string;
  isInvite?: boolean;
  logo?: string;
  /** Account lockout state; only set for members (not invites). */
  lockState?: TeamMemberLockState;
};

export enum TeamMemberLockState {
  NONE = 'NONE',
  SOFT = 'SOFT',
  MFA_SOFT = 'MFA_SOFT',
  MFA_REQUEST = 'MFA_REQUEST',
  HARD = 'HARD',
}

export enum TeamMemberRole {
  ADMIN = 'ADMIN',
  VIEWER = 'VIEWER',
  OWNER = 'OWNER',
}
