export interface JwtDto {
  userId: string;
  /**
   * Session id: `jti` of the refresh token issued with this access token. The request is refused
   * once that refresh token is revoked or expired.
   */
  sid?: string;
  /**
   * Issued at
   */
  iat: number;
  /**
   * Expiration time
   */
  exp: number;
  /**
   * Set on refresh ('refresh') and MFA challenge ('mfa_challenge') tokens, absent on access tokens
   */
  tokenType?: string;
}
