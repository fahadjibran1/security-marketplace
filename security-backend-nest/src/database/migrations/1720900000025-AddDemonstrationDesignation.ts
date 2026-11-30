import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Migration 78: the server-controlled demonstration designation (Google Play reviewer access, L-MKT-01 / L-DEMO-02).
 *
 *   companies."isDemo"             boolean NOT NULL DEFAULT false   the company is an S4 demonstration company
 *   guard_profiles."demoCompanyId" integer NULL                     the ONE demonstration company this Guard belongs to
 *
 * Both are set only by PUT /admin/demonstration/companies/:companyId (Platform Admin with a two-step verified session,
 * atomic, audited, one-way). No company or Guard request can set them, and no route clears them.
 *
 * Additive only: two new columns whose defaults leave every existing company genuine (false) and every existing Guard
 * genuine (NULL), so genuine behaviour is unchanged. The previous release never reads either column, so rolling the
 * application back needs no schema change (see the rollback procedure: demonstration activity must be contained first,
 * because the previous release does not enforce the separation).
 *
 * No foreign key on demoCompanyId on purpose: a dangling value can only restrict that Guard further (it matches no
 * company), never widen access, and the designation route validates the company inside the same transaction.
 *
 * Reversible: down() drops both columns (every account becomes genuine again; run it only after containment).
 */
export class AddDemonstrationDesignation1720900000025 implements MigrationInterface {
  name = 'AddDemonstrationDesignation1720900000025';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "companies" ADD COLUMN IF NOT EXISTS "isDemo" boolean NOT NULL DEFAULT false`);
    await queryRunner.query(`ALTER TABLE "guard_profiles" ADD COLUMN IF NOT EXISTS "demoCompanyId" integer`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "guard_profiles" DROP COLUMN IF EXISTS "demoCompanyId"`);
    await queryRunner.query(`ALTER TABLE "companies" DROP COLUMN IF EXISTS "isDemo"`);
  }
}
