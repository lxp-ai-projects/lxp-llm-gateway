import { IsArray, ArrayMaxSize, Matches } from 'class-validator';
import { IsBoolean, IsOptional, IsString, MinLength } from 'class-validator';

export class UpdateProviderCredentialDto {
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsString()
  @MinLength(1)
  label?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  apiToken?: string;

  @IsOptional()
  @IsString()
  @MinLength(1)
  baseUrl?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(16)
  @Matches(/^gs:\/\/[a-z0-9][a-z0-9._-]{1,221}[a-z0-9]\/(?:[A-Za-z0-9_-]+\/)*$/, {
    each: true,
  })
  googleCloudStoragePrefixes?: string[];
}
