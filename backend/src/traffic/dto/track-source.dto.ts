import { IsIn, IsString, IsUUID, Matches, MaxLength, ValidateIf } from 'class-validator';

const DEVICE_TYPES = ['mobile', 'tablet', 'desktop'] as const;
const LABEL = /^[a-z0-9_.-]{1,60}$/;

export class TrackSourceDto {
  @IsUUID()
  sessionId!: string;

  @IsIn(DEVICE_TYPES)
  deviceType!: 'mobile' | 'tablet' | 'desktop';

  @Matches(LABEL)
  source!: string;

  @ValidateIf((_, v) => v !== '')
  @Matches(LABEL)
  campaign!: string;

  @IsString()
  @MaxLength(200)
  path!: string;
}
