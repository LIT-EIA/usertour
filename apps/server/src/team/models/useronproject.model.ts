import { BaseModel } from '@/common/models/base.model';
import { Project } from '@/projects/models/project.model';
import { User } from '@/users/models/user.model';
import { Field, ObjectType, registerEnumType } from '@nestjs/graphql';
import { LockState, Role } from '@prisma/client';

registerEnumType(Role, {
  name: 'Role',
  description: 'User role',
});

registerEnumType(LockState, {
  name: 'LockState',
  description: 'Account lockout state',
});

@ObjectType()
export class UserOnProject extends BaseModel {
  @Field(() => Role)
  role: Role;

  @Field()
  actived: boolean;

  @Field(() => Project)
  project: Project;

  @Field(() => User, { nullable: true })
  user?: User;

  @Field(() => LockState, {
    nullable: true,
    description:
      'Lock state of the member, only set by getTeamMembers (tenant Admins and Super Admins)',
  })
  userLockState?: LockState;
}
