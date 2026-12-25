import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 79 — S4-001: admin-assisted Guard email correction.
 *
 * user_verification_tokens gains a nullable "targetEmail" so an email_change token is bound to the
 * replacement mailbox as well as the user. Existing password_reset and email_verification rows stay
 * NULL. purpose remains a varchar validated by the application, so the new purpose is not an ALTER TYPE.
 *
 * guard_email_corrections records who initiated the correction, the replacement address, how identity
 * was checked, and the reason. users.email is not changed by this migration.
 *
 * Additive only. Reversible: down() drops the table and the column.
 */
export class AddGuardEmailCorrection1720900000026 implements MigrationInterface {
  name = 'AddGuardEmailCorrection1720900000026';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "user_verification_tokens"
        ADD COLUMN IF NOT EXISTS "targetEmail" CHARACTER VARYING(320) NULL
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "guard_email_corrections" (
        "id" SERIAL NOT NULL,
        "userId" INTEGER NOT NULL,
        "guardProfileId" INTEGER NOT NULL,
        "replacementEmail" CHARACTER VARYING(320) NOT NULL,
        "verificationMethod" CHARACTER VARYING(40) NOT NULL,
        "identityConfirmed" BOOLEAN NOT NULL,
        "reason" CHARACTER VARYING(300) NOT NULL,
        "status" CHARACTER VARYING(16) NOT NULL DEFAULT 'pending',
        "initiatedByAdminId" INTEGER NOT NULL,
        "tokenId" INTEGER NULL,
        "expiresAt" TIMESTAMPTZ NOT NULL,
        "completedAt" TIMESTAMPTZ NULL,
        "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
        CONSTRAINT "PK_guard_email_corrections" PRIMARY KEY ("id"),
        CONSTRAINT "FK_guard_email_corrections_user" FOREIGN KEY ("userId")
          REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_guard_email_corrections_guard" FOREIGN KEY ("guardProfileId")
          REFERENCES "guard_profiles"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_guard_email_corrections_user_status"
        ON "guard_email_corrections" ("userId", "status")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_guard_email_corrections_user_status"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "guard_email_corrections"`);
    await queryRunner.query(`ALTER TABLE "user_verification_tokens" DROP COLUMN IF EXISTS "targetEmail"`);
  }
}
