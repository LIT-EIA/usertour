import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { GqlExecutionContext } from '@nestjs/graphql';

import { NoPermissionError } from '@/common/errors';
import { ProjectsService } from '@/projects/projects.service';

/** For operations on no single tenant (listing or creating tenants): Super Admins only. */
@Injectable()
export class SuperAdminGuard implements CanActivate {
  constructor(
    @Inject(ProjectsService)
    private readonly projectsService: ProjectsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const { req } = GqlExecutionContext.create(context).getContext();
    if (!(await this.projectsService.isSuperAdmin(req.user?.id))) {
      throw new NoPermissionError();
    }
    return true;
  }
}
