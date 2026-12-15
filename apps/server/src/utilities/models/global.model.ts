import { Field, ObjectType } from '@nestjs/graphql';

@ObjectType()
export class GlobalConfig {
  @Field(() => Boolean)
  enabledBilling: boolean;

  @Field(() => Boolean)
  isSelfHostedMode: boolean;

  @Field(() => String, { nullable: true })
  apiUrl: string;

  @Field(() => Boolean, { description: 'Hide the Companies menu and pages (HIDE_COMPANIES)' })
  hideCompanies: boolean;
}
