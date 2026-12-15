-- Roles: Owner becomes Super Admin (access to every tenant), Admin becomes Creator,
-- and a new tenant-scoped Admin role is added. Renaming keeps existing memberships and invites.
ALTER TYPE "Role" RENAME VALUE 'OWNER' TO 'SUPER_ADMIN';
ALTER TYPE "Role" RENAME VALUE 'ADMIN' TO 'CREATOR';
ALTER TYPE "Role" ADD VALUE 'ADMIN';

-- Every account except Super Admins belongs to one tenant only: keep the active membership
-- (else the oldest) and drop the others.
DELETE FROM "UserOnProject" AS uop
USING (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY "userId"
           ORDER BY actived DESC, "createdAt" ASC, id ASC
         ) AS rank
  FROM "UserOnProject"
  WHERE "userId" IS NOT NULL
    AND "userId" NOT IN (
      SELECT "userId" FROM "UserOnProject"
      WHERE role = 'SUPER_ADMIN' AND "userId" IS NOT NULL
    )
) AS ranked
WHERE uop.id = ranked.id AND ranked.rank > 1;

-- The kept membership is the one the web app opens.
UPDATE "UserOnProject" SET actived = true
WHERE "userId" IS NOT NULL
  AND "userId" NOT IN (
    SELECT "userId" FROM "UserOnProject"
    WHERE role = 'SUPER_ADMIN' AND "userId" IS NOT NULL
  );

-- Origins allowed to load each environment through the SDK
ALTER TABLE "Environment" ADD COLUMN "allowedUrls" TEXT[] DEFAULT ARRAY[]::TEXT[];
