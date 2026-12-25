import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { User } from '../../user/entities/user.entity';
import { GuardProfile } from '../../guard-profile/entities/guard-profile.entity';

export const EMAIL_CORRECTION_STATUSES = ['pending', 'completed', 'superseded'] as const;
export type EmailCorrectionStatus = (typeof EMAIL_CORRECTION_STATUSES)[number];

export const EMAIL_CORRECTION_VERIFICATION_METHODS = [
  'sia_licence_and_identity',
  'phone_and_identity',
  'in_person',
  'other_verified',
] as const;
export type EmailCorrectionVerificationMethod = (typeof EMAIL_CORRECTION_VERIFICATION_METHODS)[number];

export const EMAIL_CORRECTION_REASON_MAX = 300;
export const EMAIL_CORRECTION_NOTE_MAX = 200;

/**
 * A Platform Admin initiated correction of a Guard's sign-in email (S4-001). The account's email is not
 * changed until the replacement mailbox redeems the dedicated email_change token. The SIA licence, user
 * id and Guard profile stay on the same rows throughout.
 */
@Entity('guard_email_corrections')
@Index('IDX_guard_email_corrections_user_status', ['userId', 'status'])
export class GuardEmailCorrection {
  @PrimaryGeneratedColumn()
  id!: number;

  @ManyToOne(() => User, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user!: User;

  @Column({ type: 'int' })
  userId!: number;

  @ManyToOne(() => GuardProfile, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'guardProfileId' })
  guardProfile!: GuardProfile;

  @Column({ type: 'int' })
  guardProfileId!: number;

  /** Canonical (trimmed, lowercased) replacement address the verification link is sent to. */
  @Column({ type: 'varchar', length: 320 })
  replacementEmail!: string;

  @Column({ type: 'varchar', length: 40 })
  verificationMethod!: EmailCorrectionVerificationMethod;

  @Column({ type: 'boolean' })
  identityConfirmed!: boolean;

  @Column({ type: 'varchar', length: 300 })
  reason!: string;

  @Column({ type: 'varchar', length: 16, default: 'pending' })
  status!: EmailCorrectionStatus;

  @Column({ type: 'int' })
  initiatedByAdminId!: number;

  @Column({ type: 'int', nullable: true })
  tokenId?: number | null;

  @Column({ type: 'timestamptz' })
  expiresAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  completedAt?: Date | null;

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt!: Date;
}
