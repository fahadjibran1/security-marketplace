import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 79: structured company verification evidence (S4-003).
 *
 * Timestamp 1720900000030 is deliberately after live production Migration 78
 * (AddDemonstrationDesignation1720900000025) and after 1720900000026, so this file cannot collide
 * with another in-flight migration that uses the next sequential identifier.
 *
 *   company_verification_records  one row per company, every evidence column nullable or defaulted
 *
 * Additive only. companies."verificationStatus" is never updated: live approvals stay as they are.
 * Existing approved or suspended companies that have no verification record are inserted with
 * legacyEvidenceReviewRequired = true so administrators can see that evidence review is still needed.
 * The Migration 76 auto-backfill (approved, verificationDecidedAt NULL) is included in that set.
 *
 * Reversible: down() drops the table. Live company rows are unchanged either way.
 */
export class AddCompanyVerificationRecords1720900000030 implements MigrationInterface {
  name = 'AddCompanyVerificationRecords1720900000030';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "company_verification_records" (
        "id" SERIAL NOT NULL,
        "companyId" integer NOT NULL,
        "companiesHouseStatus" character varying(32),
        "companiesHouseNumberChecked" character varying(32),
        "companiesHouseCheckedAt" TIMESTAMP WITH TIME ZONE,
        "companiesHouseReference" character varying(200),
        "representativeName" character varying(200),
        "representativeRole" character varying(120),
        "representativeVerificationStatus" character varying(32),
        "licences" jsonb NOT NULL DEFAULT '[]',
        "supportingDocumentReferences" text,
        "supportingNotes" text,
        "reviewDueAt" TIMESTAMP WITH TIME ZONE,
        "evidenceVerified" boolean NOT NULL DEFAULT false,
        "checklistComplete" boolean NOT NULL DEFAULT false,
        "reviewerUserId" integer,
        "reviewedAt" TIMESTAMP WITH TIME ZONE,
        "reviewerDecisionNote" text,
        "legacyEvidenceReviewRequired" boolean NOT NULL DEFAULT false,
        "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_company_verification_records" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_company_verification_records_companyId" UNIQUE ("companyId")
      )
    `);
    await queryRunner.query(`
      ALTER TABLE "company_verification_records"
        ADD CONSTRAINT "FK_company_verification_records_company"
        FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE CASCADE ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      INSERT INTO "company_verification_records" ("companyId", "legacyEvidenceReviewRequired")
      SELECT c.id, true
        FROM "companies" c
       WHERE c."verificationStatus" IN ('approved', 'suspended')
         AND NOT EXISTS (
           SELECT 1 FROM "company_verification_records" r WHERE r."companyId" = c.id
         )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "company_verification_records" DROP CONSTRAINT "FK_company_verification_records_company"`);
    await queryRunner.query(`DROP TABLE "company_verification_records"`);
  }
}
