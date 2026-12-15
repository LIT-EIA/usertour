import { Resolver, Mutation, Query, Args } from '@nestjs/graphql';
import { UseGuards } from '@nestjs/common';
import { Project } from './models/project.model';
import { LicenseInfo } from './models/license-info.model';
import { ProjectsService } from './projects.service';
import { UserEntity } from '@/common/decorators/user.decorator';
import { User } from '@/users/models/user.model';
import { ProjectsGuard } from './projects.guard';
import { SuperAdminGuard } from './super-admin.guard';
import { CreateProjectInput } from './dto/createProject.input';
import { SUPER_ADMIN_ROLES, Roles } from '@/common/decorators/roles.decorator';

/** A project is a tenant. Only Super Admins create, rename or license tenants. */
@Resolver(() => Project)
export class ProjectsResolver {
  constructor(private projectsService: ProjectsService) {}

  @Query(() => LicenseInfo, { nullable: true })
  @UseGuards(ProjectsGuard)
  @Roles(SUPER_ADMIN_ROLES)
  async getProjectLicenseInfo(@Args('projectId') projectId: string) {
    return this.projectsService.getProjectLicenseInfo(projectId);
  }

  @Query(() => [Project])
  @UseGuards(SuperAdminGuard)
  async listTenants() {
    return this.projectsService.listTenants();
  }

  @Mutation(() => Project)
  @UseGuards(SuperAdminGuard)
  async createTenant(@Args('data') data: CreateProjectInput) {
    return this.projectsService.createTenant(data);
  }

  @Mutation(() => Project)
  @UseGuards(ProjectsGuard)
  @Roles(SUPER_ADMIN_ROLES)
  async updateProjectName(
    @UserEntity() user: User,
    @Args('projectId') projectId: string,
    @Args('name') name: string,
  ) {
    return this.projectsService.updateProjectName(user.id, projectId, name);
  }

  @Mutation(() => Project)
  @UseGuards(ProjectsGuard)
  @Roles(SUPER_ADMIN_ROLES)
  async updateProjectLicense(
    @UserEntity() user: User,
    @Args('projectId') projectId: string,
    @Args('license') license: string,
  ) {
    return this.projectsService.updateProjectLicense(user.id, projectId, license);
  }
}
