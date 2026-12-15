import { Field, ObjectType } from '@nestjs/graphql';

// Third-party (OAuth) sign-in has been removed; email/password is the only provider.
export type AuthProvider = 'email';

@ObjectType()
export class AuthConfigItem {
  @Field(() => String)
  provider: AuthProvider;
}
