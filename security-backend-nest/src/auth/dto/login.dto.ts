import { Transform } from 'class-transformer';
import { IsEmail, IsString } from 'class-validator';
import { trimEmail } from '../email-normalize';

export class LoginDto {
  @Transform(({ value }) => (typeof value === 'string' ? trimEmail(value) : value))
  @IsEmail()
  email!: string;

  @IsString()
  password!: string;
}
