import { ArrayUnique, IsArray, IsBoolean, IsIn, IsString, Length, MaxLength } from 'class-validator';

export const CHECK_KINDS = ['duplicate', 'missing', 'misinfo', 'links'] as const;
export type CheckKind = (typeof CHECK_KINDS)[number];

/** Empty `kinds` takes the event off the check. */
export class SaveCheckDto {
  @IsArray()
  @ArrayUnique()
  @IsIn(CHECK_KINDS, { each: true })
  kinds!: CheckKind[];

  @IsString()
  @MaxLength(1000, { message: 'Комментарий: до 1000 символов' })
  comment!: string;
}

export class ReportNotifyDto {
  @IsBoolean()
  on!: boolean;
}

export class IgnoreLinkDto {
  @IsString()
  @Length(1, 4000)
  url!: string;
}

export class DistinctPairDto {
  @IsString()
  @Length(1, 100)
  a!: string;

  @IsString()
  @Length(1, 100)
  b!: string;
}
