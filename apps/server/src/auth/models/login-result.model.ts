import { Field, ObjectType } from '@nestjs/graphql';
import { GraphQLJWT } from 'graphql-scalars';

/**
 * Result of a password login step. With MFA on, the password step returns `mfaRequired` and a
 * short-lived `mfaToken` instead of session tokens; `verifyMfaCode` then returns the tokens.
 */
@ObjectType()
export class LoginResult {
  @Field({ description: 'True when an emailed code must be submitted with verifyMfaCode' })
  mfaRequired: boolean;

  @Field(() => String, { nullable: true, description: 'MFA challenge token (15 minutes)' })
  mfaToken?: string;

  @Field(() => GraphQLJWT, { nullable: true, description: 'JWT access token' })
  accessToken?: string;

  @Field(() => GraphQLJWT, { nullable: true, description: 'JWT refresh token' })
  refreshToken?: string;

  @Field(() => String, { nullable: true })
  redirectUrl?: string;
}
