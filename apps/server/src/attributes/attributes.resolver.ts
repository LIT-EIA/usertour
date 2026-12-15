import { EDITOR_ROLES, MEMBER_ROLES, Roles } from '@/common/decorators/roles.decorator';
import { UseGuards } from '@nestjs/common';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { AttributesGuard } from './attributes.guard';
import { AttributesService } from './attributes.service';
import {
  CreateAttributeInput,
  DeleteAttributeInput,
  QueryAttributeInput,
  UpdateAttributeInput,
} from './dto/attribute.input';
import { Attribute } from './models/attribute.model';

@Resolver(() => Attribute)
@UseGuards(AttributesGuard)
export class AttributesResolver {
  constructor(private service: AttributesService) {}

  @Mutation(() => Attribute)
  @Roles(EDITOR_ROLES)
  async createAttribute(@Args('data') data: CreateAttributeInput) {
    return this.service.create(data);
  }

  @Mutation(() => Attribute)
  @Roles(EDITOR_ROLES)
  async updateAttribute(@Args('data') data: UpdateAttributeInput) {
    return await this.service.update(data);
  }

  @Mutation(() => Attribute)
  @Roles(EDITOR_ROLES)
  async deleteAttribute(@Args('data') { id }: DeleteAttributeInput) {
    return await this.service.delete(id);
  }

  @Query(() => [Attribute])
  @Roles(MEMBER_ROLES)
  async listAttributes(@Args() { projectId, bizType }: QueryAttributeInput) {
    return await this.service.list(projectId, bizType);
  }
}
