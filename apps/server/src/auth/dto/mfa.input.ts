import { Field, InputType } from '@nestjs/graphql';
import { IsBoolean, IsNotEmpty, IsOptional, Matches } from 'class-validator';

@InputType()
export class VerifyMfaCodeInput {
  @Field()
  @IsNotEmpty()
  mfaToken: string;

  @Field()
  @Matches(/^\s*\d{6}\s*$/)
  code: string;

  @Field({ nullable: true, description: 'Skip the MFA code on this browser for 30 days' })
  @IsOptional()
  @IsBoolean()
  rememberDevice?: boolean;
}

@InputType()
export class ResendMfaCodeInput {
  @Field()
  @IsNotEmpty()
  mfaToken: string;
}
