import { GuardApprovalStatus, GuardAvailability } from '../entities/guard-profile.entity';

export class GuardProfileAdminResponseDto {
  id!: number;
  fullName!: string;
  phone!: string;
  locationSharingEnabled!: boolean;
  approvalStatus!: GuardApprovalStatus;
  isApproved!: boolean;
  status!: string;
  availability!: GuardAvailability;
  siaLicenseNumber!: string;
  siaExpiryDate?: string | null;
  rightToWorkStatus?: string | null;
  rightToWorkExpiryDate?: string | null;
  notes?: string | null;
  /** Registration date of the Guard account (users.createdAt). */
  createdAt!: Date;
  isEmailVerified!: boolean;
  hasSia!: boolean;
  profileComplete!: boolean;
  user!: {
    id: number;
    email: string;
    status: string;
    role: string;
    isEmailVerified: boolean;
    lastLoginAt?: Date | null;
    createdAt: Date;
    updatedAt: Date;
  };
}
