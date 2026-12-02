export interface JwtDto {
  userId: string;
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
