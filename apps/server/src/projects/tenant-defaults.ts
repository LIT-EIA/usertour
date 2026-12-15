import { SegmentBizType, SegmentDataType } from '@/biz/models/segment.model';
import { initializationThemes } from '@/common/initialization/initialization';

import type { Prisma } from '@prisma/client';

/** What every new tenant starts with: base segments, a Production environment, themes, English. */
export const buildTenantCreateData = (name: string): Prisma.ProjectCreateInput => ({
  name,
  segments: {
    create: [
      {
        name: 'All Users',
        bizType: SegmentBizType.USER,
        dataType: SegmentDataType.ALL,
        data: [],
      },
      {
        name: 'All Companies',
        bizType: SegmentBizType.COMPANY,
        dataType: SegmentDataType.ALL,
        data: [],
      },
    ],
  },
  environments: {
    create: [{ name: 'Production' }],
  },
  themes: { create: [...initializationThemes] },
  localizations: {
    create: [
      {
        locale: 'en-US',
        name: 'English',
        code: 'en-US',
        isDefault: true,
      },
    ],
  },
});
