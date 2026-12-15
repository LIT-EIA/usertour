import { Injectable } from '@nestjs/common';
import { PrismaService } from 'nestjs-prisma';
import { CreateProjectInput } from './dto/createProject.input';
import {
  ParamsError,
  InvalidLicenseError,
  LicenseExpiredError,
  LicenseProjectMismatchError,
  LicenseDecodeError,
} from '@/common/errors';
import { LicenseService } from '@/license/license.service';
import { initialization } from '@/common/initialization/initialization';
import { getTenantAccess, isSuperAdmin } from '@/common/tenancy/tenant-access';
import { buildTenantCreateData } from './tenant-defaults';

@Injectable()
export class ProjectsService {
  constructor(
    private prisma: PrismaService,
    private licenseService: LicenseService,
  ) {}

  /** Every tenant, for Super Admins (checked by SuperAdminGuard). */
  async listTenants() {
    return await this.prisma.project.findMany({ orderBy: { createdAt: 'asc' } });
  }

  /** New tenant with default data. It has no members: Super Admins reach it without one. */
  async createTenant({ name }: CreateProjectInput) {
    return await this.prisma.$transaction(async (tx) => {
      const project = await tx.project.create({ data: buildTenantCreateData(name.trim()) });
      await initialization(tx, project.id);
      return project;
    });
  }

  /** Role the user acts with in the tenant (Super Admins act as SUPER_ADMIN everywhere). */
  async getUserProject(userId: string, projectId: string) {
    return await getTenantAccess(this.prisma, userId, projectId);
  }

  /** Whether every given theme belongs to the tenant: themes never cross tenants. */
  async areThemesInTenant(projectId: string, themeIds: readonly string[]) {
    const ids = [...new Set(themeIds)];
    if (ids.length === 0) {
      return true;
    }
    const count = await this.prisma.theme.count({ where: { id: { in: ids }, projectId } });
    return count === ids.length;
  }

  async isSuperAdmin(userId: string) {
    return await isSuperAdmin(this.prisma, userId);
  }

  async getProject(projectId: string) {
    return await this.prisma.project.findUnique({
      where: { id: projectId },
    });
  }

  async getProjectLicenseInfo(projectId: string) {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
    });

    if (!project || !project.license) {
      return null;
    }

    try {
      const validationResult = await this.licenseService.validateLicense(project.license);
      const payload = await this.licenseService.getLicensePayload(project.license);
      const expirationInfo = await this.licenseService.getExpirationInfo(project.license);

      return {
        license: project.license,
        payload: payload,
        isValid: validationResult.isValid,
        isExpired: expirationInfo?.isExpired || false,
        error: validationResult.error || null,
        daysRemaining: expirationInfo?.daysUntilExpiration || null,
      };
    } catch {
      return null;
    }
  }

  async updateProjectName(userId: string, projectId: string, name: string) {
    // Check if user has access to the project
    const userProject = await this.getUserProject(userId, projectId);
    if (!userProject) {
      throw new ParamsError('Project not found or no access');
    }

    const trimmedName = name.trim();
    if (!trimmedName) {
      throw new ParamsError('Tenant name is required');
    }
    return this.prisma.project.update({
      where: { id: projectId },
      data: { name: trimmedName },
    });
  }

  async updateProjectLicense(userId: string, projectId: string, license: string) {
    // Check if user has access to the project
    const userProject = await this.getUserProject(userId, projectId);
    if (!userProject) {
      throw new ParamsError('Project not found or no access');
    }

    // Validate license
    const validationResult = await this.licenseService.validateLicense(license);
    if (!validationResult.isValid) {
      throw new InvalidLicenseError();
    }

    // Get license payload to check plan type
    const licensePayload = await this.licenseService.getLicensePayload(license);
    if (!licensePayload) {
      throw new LicenseDecodeError();
    }

    // Check if license projectId matches the target project
    if (licensePayload.projectId !== projectId) {
      throw new LicenseProjectMismatchError();
    }

    // Check if license is expired
    const expirationInfo = await this.licenseService.getExpirationInfo(license);
    if (expirationInfo?.isExpired) {
      throw new LicenseExpiredError();
    }

    return this.prisma.project.update({
      where: { id: projectId },
      data: { license },
    });
  }
}
