import { Field, InputType, Int } from '@nestjs/graphql';
import {
  ArrayMaxSize,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

import { MAX_ALLOWED_URLS } from '../allowed-urls';

// Same values as LauncherFocusTrap in @usertour/types
export const LAUNCHER_FOCUS_TRAPS = [
  'auto',
  'focus-trap',
  'radix',
  'mui',
  'dojo',
  'cached',
  'carbon',
  'slow',
  'custom-adapter',
];

@InputType()
export class CreateEnvironmentInput {
  @Field()
  @IsNotEmpty()
  name: string;

  @Field()
  @IsNotEmpty()
  projectId: string;
}

@InputType()
export class UpdateEnvironmentInput {
  @Field(() => String)
  @IsNotEmpty()
  id: string;

  @Field()
  @IsNotEmpty()
  name: string;
}

@InputType()
export class DeleteEnvironmentInput {
  @Field(() => String)
  @IsNotEmpty()
  id: string;
}

@InputType()
export class UpdateEnvironmentLauncherFocusInput {
  @Field(() => String)
  @IsNotEmpty()
  id: string;

  @Field(() => String)
  @IsIn(LAUNCHER_FOCUS_TRAPS)
  trap: string;

  // null uses the trap preset
  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(5000)
  tabWindowMs?: number | null;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(5000)
  holdFocusMs?: number | null;

  @Field(() => Int, { nullable: true })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10)
  maxHoldCount?: number | null;
}

@InputType()
export class UpdateEnvironmentAllowedUrlsInput {
  @Field(() => String)
  @IsNotEmpty()
  id: string;

  /** http(s) URLs the SDK may serve this environment to; an empty list allows any origin. */
  @Field(() => [String])
  @IsArray()
  @ArrayMaxSize(MAX_ALLOWED_URLS)
  @IsString({ each: true })
  allowedUrls: string[];
}
