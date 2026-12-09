import { IsBoolean } from 'class-validator';

export class ActivationLigneDto {
  @IsBoolean()
  active!: boolean;
}
