import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Company } from './company.entity';

/** One recorded licence or accreditation on a company verification record. */
export type CompanyVerificationLicence = {
  kind: string;
  reference: string;
  expiresAt: string | null;
  notes: string | null;
};

/**
 * S4-003: structured, evidence-backed company verification (Migration 79). One row per company.
 * Existing companies keep their live verificationStatus; this table only records the checks.
 */
@Entity('company_verification_records')
export class CompanyVerificationRecord {
  @PrimaryGeneratedColumn()
  id!: number;

  @Column({ unique: true })
  companyId!: number;

  @OneToOne(() => Company, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'companyId' })
  company?: Company;

  /** Companies House (or equivalent register) outcome: unchecked | verified | mismatch | not_applicable. */
  @Column({ type: 'varchar', length: 32, nullable: true })
  companiesHouseStatus?: string | null;

  @Column({ type: 'varchar', length: 32, nullable: true })
  companiesHouseNumberChecked?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  companiesHouseCheckedAt?: Date | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  companiesHouseReference?: string | null;

  @Column({ type: 'varchar', length: 200, nullable: true })
  representativeName?: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  representativeRole?: string | null;

  /** unchecked | verified | failed */
  @Column({ type: 'varchar', length: 32, nullable: true })
  representativeVerificationStatus?: string | null;

  @Column({ type: 'jsonb', default: () => "'[]'" })
  licences!: CompanyVerificationLicence[];

  @Column({ type: 'text', nullable: true })
  supportingDocumentReferences?: string | null;

  @Column({ type: 'text', nullable: true })
  supportingNotes?: string | null;

  @Column({ type: 'timestamptz', nullable: true })
  reviewDueAt?: Date | null;

  /** Reviewer confirmation that the recorded checks were completed. */
  @Column({ type: 'boolean', default: false })
  evidenceVerified!: boolean;

  @Column({ type: 'boolean', default: false })
  checklistComplete!: boolean;

  @Column({ type: 'int', nullable: true })
  reviewerUserId?: number | null;

  @Column({ type: 'timestamptz', nullable: true })
  reviewedAt?: Date | null;

  @Column({ type: 'text', nullable: true })
  reviewerDecisionNote?: string | null;

  /**
   * True for companies that were already approved or suspended when Migration 79 ran and had no
   * evidence-backed record. Live verificationStatus is left unchanged.
   */
  @Column({ type: 'boolean', default: false })
  legacyEvidenceReviewRequired!: boolean;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
