export type Environment = {
  id: string;
  name: string;
  token: string;
  createdAt: string;
  // Owner only
  launcherFocusTrap?: string;
  launcherTabWindowMs?: number | null;
  launcherHoldFocusMs?: number | null;
  launcherMaxHoldCount?: number | null;
  /** Origins the SDK may be served to; empty allows any origin */
  allowedUrls?: string[];
};

export type Project = {
  id?: string;
  role?: string;
  actived?: boolean;
  name?: string;
  logoUrl?: string;
  environments?: Environment[];
  customerId?: string;
  subscriptionId?: string;
};
