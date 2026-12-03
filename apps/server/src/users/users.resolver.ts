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

  @ResolveField('projects')
  async projects(@Parent() author: User) {
    const userOnProjects = await this.prisma.user
      .findUnique({ where: { id: author.id } })
      .projects({ include: { project: true } });
    const activeProject = userOnProjects?.find((p) => p.actived)?.project;
    if (activeProject) {
      await this.authService.addInitializeProjectJob(activeProject.id);
    }
    return userOnProjects;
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
