import {
  EDITOR_ROLES,
  MEMBER_ROLES,
  TENANT_ADMIN_ROLES,
  Roles,
} from '@/common/decorators/roles.decorator';
import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { ProjectIdArgs } from './args/project-id.args';
import {
  CreateEnvironmentInput,
  DeleteEnvironmentInput,
  UpdateEnvironmentAllowedUrlsInput,
  UpdateEnvironmentInput,
  UpdateEnvironmentLauncherFocusInput,
} from './dto/environment.input';
import { EnvironmentsGuard } from './environments.guard';
import { EnvironmentsService } from './environments.service';
import { Environment } from './models/environment.model';
import { AccessToken } from './dto/access-token.dto';
import { CreateAccessTokenInput } from './dto/access-token.dto';

@Resolver(() => Environment)
@UseGuards(EnvironmentsGuard)
export class EnvironmentsResolver {
  constructor(private environmentsService: EnvironmentsService) {}

  @Mutation(() => Environment)
  @Roles(EDITOR_ROLES)
  async createEnvironments(@Args('data') newData: CreateEnvironmentInput) {
    return this.environmentsService.create(newData);
  }

  @Mutation(() => Environment)
  @Roles(EDITOR_ROLES)
  async updateEnvironments(@Args('data') input: UpdateEnvironmentInput) {
    return this.environmentsService.update(input);
  }

  @Mutation(() => Environment)
  @Roles(TENANT_ADMIN_ROLES)
  async updateEnvironmentLauncherFocus(@Args('data') input: UpdateEnvironmentLauncherFocusInput) {
    return this.environmentsService.updateLauncherFocus(input);
  }

  @Mutation(() => Environment)
  @Roles(TENANT_ADMIN_ROLES)
  async updateEnvironmentAllowedUrls(@Args('data') input: UpdateEnvironmentAllowedUrlsInput) {
    return this.environmentsService.updateAllowedUrls(input);
  }

  @Mutation(() => Environment)
  @Roles(EDITOR_ROLES)
  async deleteEnvironments(@Args('data') { id }: DeleteEnvironmentInput) {
    return await this.environmentsService.delete(id);
  }

  @Query(() => [Environment])
  @Roles(MEMBER_ROLES)
  userEnvironments(@Args() { projectId }: ProjectIdArgs) {
    return this.environmentsService.listEnvsByProjectId(projectId);
  }

  @Query(() => [AccessToken])
  @Roles(TENANT_ADMIN_ROLES)
  async listAccessTokens(@Args('environmentId') environmentId: string) {
    const accessTokens = await this.environmentsService.findAllAccessTokens(environmentId);
    return accessTokens.map((accessToken) => ({
      ...accessToken,
      accessToken: `ak_${accessToken.accessToken.slice(0, 4)}...${accessToken.accessToken.slice(-4)}`,
    }));
  }

  @Query(() => String)
  @Roles(TENANT_ADMIN_ROLES)
  async getAccessToken(
    @Args('environmentId') environmentId: string,
    @Args('accessTokenId') accessTokenId: string,
  ) {
    const accessToken = await this.environmentsService.findOneAccessToken(
      environmentId,
      accessTokenId,
    );
    return `ak_${accessToken.accessToken}`;
  }

  @Mutation(() => AccessToken)
  @Roles(TENANT_ADMIN_ROLES)
  async createAccessToken(
    @Args('environmentId') environmentId: string,
    @Args('input') input: CreateAccessTokenInput,
  ) {
    const accessToken = await this.environmentsService.createAccessToken(environmentId, input);
    return {
      ...accessToken,
      accessToken: `ak_${accessToken.accessToken}`,
    };
  }

  @Mutation(() => Boolean)
  @Roles(TENANT_ADMIN_ROLES)
  async deleteAccessToken(
    @Args('environmentId') environmentId: string,
    @Args('accessTokenId') accessTokenId: string,
  ) {
    await this.environmentsService.removeAccessToken(environmentId, accessTokenId);
    return true;
  }
}
