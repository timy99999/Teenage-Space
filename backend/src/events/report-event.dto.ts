import { Transform } from 'class-transformer';
import { IsString, Length } from 'class-validator';

export class ReportEventDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(1, 1000, { message: 'Опишите ошибку: до 1000 символов' })
  message!: string;
}
