import { Type } from 'class-transformer';
import {
  IsArray, IsBoolean, IsDateString, IsIn, IsOptional, IsString, MaxLength, ValidateNested,
} from 'class-validator';
import { COMPANIES_HOUSE_STATUSES, REPRESENTATIVE_VERIFICATION_STATUSES } from '../company-verification';

export class CompanyVerificationLicenceDto {
  @IsString()
  @MaxLength(40)
  kind!: string;

  @IsString()
  @MaxLength(200)
  reference!: string;

  @IsOptional()
  @IsDateString()
  expiresAt?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;
}

/** Platform Admin: record or update the structured verification checklist for one company. */
export class SaveCompanyVerificationEvidenceDto {
  @IsOptional()
  @IsIn([...COMPANIES_HOUSE_STATUSES])
  companiesHouseStatus?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  companiesHouseNumberChecked?: string | null;

  @IsOptional()
  @IsDateString()
  companiesHouseCheckedAt?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  companiesHouseReference?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  representativeName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  representativeRole?: string | null;

  @IsOptional()
  @IsIn([...REPRESENTATIVE_VERIFICATION_STATUSES])
  representativeVerificationStatus?: string | null;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CompanyVerificationLicenceDto)
  licences?: CompanyVerificationLicenceDto[];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  supportingDocumentReferences?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  supportingNotes?: string | null;

  @IsOptional()
  @IsDateString()
  reviewDueAt?: string | null;

  @IsOptional()
  @IsBoolean()
  evidenceVerified?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reviewerDecisionNote?: string | null;
}
