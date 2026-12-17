import { IsIn, IsOptional } from 'class-validator';
import { PROVIDER_IDS, type ProviderId } from '@lxp/domain';
import type { ProviderModel } from '@lxp/provider-sdk';

export class ListModelsQueryDto {
  @IsOptional()
  @IsIn(PROVIDER_IDS)
  providerId?: ProviderId;

  @IsOptional()
  @IsIn(['true', 'false'])
  refresh?: 'true' | 'false';

  @IsOptional()
  @IsIn(['text', 'image', 'audio', 'video'])
  inputModality?: 'text' | 'image' | 'audio' | 'video';

  @IsOptional()
  @IsIn(['text', 'image', 'audio', 'video'])
  outputModality?: 'text' | 'image' | 'audio' | 'video';

  @IsOptional()
  @IsIn(['chat', 'image-generation', 'image-edit', 'video-generation', 'video-edit', 'video-extension'])
  operation?: NonNullable<NonNullable<ProviderModel['discovery']>['supportedOperations']>[number];
}
