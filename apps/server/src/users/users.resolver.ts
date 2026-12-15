import { UserEntity } from '@/common/decorators/user.decorator';
import { Args, Context, Mutation, Parent, Query, ResolveField, Resolver } from '@nestjs/graphql';
import { Request } from 'express';
import { PrismaService } from 'nestjs-prisma';
import { ChangeEmailInput } from './dto/change-email.input';
import { ChangePasswordInput } from './dto/change-password.input';
import { UpdateUserInput } from './dto/update-user.input';
import { User } from './models/user.model';
import { UsersService } from './users.service';
import { AuthService } from '@/auth/auth.service';
import { formatFullName } from '@/utils/person-name';
import { REFRESH_TOKEN_COOKIE } from '@/utils/cookie';
import { Role } from '@prisma/client';

/** Id prefix of the tenant entries listed for a Super Admin who has no membership there. */
const SUPER_ADMIN_ENTRY_PREFIX = 'super-admin:';
@Resolver(() => User)
export class UsersResolver {
  constructor(
    private usersService: UsersService,
    private prisma: PrismaService,
    private authService: AuthService,
  ) {}

  @Query(() => User)
  async me(@UserEntity() user: User): Promise<User> {
    return user;
  }

  @Mutation(() => User)
  async updateUser(@UserEntity() user: User, @Args('data') newUserData: UpdateUserInput) {
    return this.usersService.updateUser(user.id, newUserData);
  }

  @Mutation(() => User)
  async changePassword(
    @UserEntity() user: User,
    @Args('data') changePassword: ChangePasswordInput,
    @Context() context: { req: Request },
  ) {
    return this.usersService.changePassword(
      user.id,
      user.password,
      changePassword,
      context.req.cookies?.[REFRESH_TOKEN_COOKIE],
    );
  }

  @Mutation(() => User)
  async changeEmail(@UserEntity() user: User, @Args('data') input: ChangeEmailInput) {
    return this.usersService.changeEmail(user.id, user.password, input);
  }

  /**
   * The user's tenant memberships. Super Admins also get every other tenant, as an inactive
   * SUPER_ADMIN entry, so they can switch to it (switching adds the membership).
   */
  @ResolveField('projects')
  async projects(@Parent() author: User) {
    const userOnProjects =
      (await this.prisma.user
        .findUnique({ where: { id: author.id } })
        .projects({ include: { project: true } })) ?? [];
    const activeProject = userOnProjects.find((p) => p.actived)?.project;
    if (activeProject) {
      await this.authService.addInitializeProjectJob(activeProject.id);
    }
    if (!userOnProjects.some((p) => p.role === Role.SUPER_ADMIN)) {
      return userOnProjects;
    }

    const memberOf = new Set(userOnProjects.map((p) => p.projectId));
    const otherTenants = await this.prisma.project.findMany({
      where: { id: { notIn: [...memberOf] } },
      orderBy: { createdAt: 'asc' },
    });
    const superAdminEntries = otherTenants.map((project) => ({
      id: `${SUPER_ADMIN_ENTRY_PREFIX}${project.id}`,
      createdAt: project.createdAt,
      updatedAt: project.updatedAt,
      role: Role.SUPER_ADMIN,
      actived: false,
      projectId: project.id,
      userId: author.id,
      project,
    }));
    // Super Admin rights hold in every tenant, whatever role an older membership row says.
    const memberships = userOnProjects.map((p) => ({ ...p, role: Role.SUPER_ADMIN }));
    return [...memberships, ...superAdminEntries];
  }

  @ResolveField('name', () => String, { nullable: true })
  name(@Parent() user: User): string | null {
    return formatFullName(user) || null;
  }

  @ResolveField('isOAuthUser')
  async isOAuthUser(@Parent() author: User) {
    return await this.usersService.isOAuthUser(author.id);
  }
}
