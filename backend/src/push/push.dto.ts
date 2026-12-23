import { Type } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, Matches, MaxLength, ValidateBy, ValidateNested } from 'class-validator';

// The server sends requests to this address, so it must belong to a real push service
// and not to whatever host a client names.
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^[a-z0-9-]+\.push\.apple\.com$/,
  /^[a-z0-9.-]+\.push\.services\.mozilla\.com$/,
  /^[a-z0-9.-]+\.notify\.windows\.com$/
];

export function isPushEndpoint(value: unknown): boolean {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      !url.port &&
      !url.username &&
      !url.password &&
      PUSH_HOSTS.some((host) => host.test(url.hostname))
    );
  } catch {
    return false;
  }
}

const IsPushEndpoint = () =>
  ValidateBy({
    name: 'isPushEndpoint',
    validator: { validate: isPushEndpoint, defaultMessage: () => 'Этот браузер не поддерживается' }
  });

export class EndpointDto {
  @IsString()
  @MaxLength(1000)
  @IsPushEndpoint()
  endpoint!: string;
}

class SubscriptionKeysDto {
  /** Uncompressed P-256 point, 65 bytes. */
  @Matches(/^[A-Za-z0-9_-]{87}=?$/)
  p256dh!: string;

  /** 16 bytes. */
  @Matches(/^[A-Za-z0-9_-]{22}(==)?$/)
  auth!: string;
}

export class SubscribeDto extends EndpointDto {
  @ValidateNested()
  @Type(() => SubscriptionKeysDto)
  keys!: SubscriptionKeysDto;
}

export class PushSettingsDto {
  @IsOptional()
  @IsBoolean()
  deadlines?: boolean;

  @IsOptional()
  @IsBoolean()
  events?: boolean;

  @IsOptional()
  @IsBoolean()
  recommendations?: boolean;

  @IsOptional()
  @IsBoolean()
  submissions?: boolean;
}
