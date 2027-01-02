import type { StageDefinition, WorldDefinition } from './stageTypes.ts';
import { WORLD_1, WORLD_1_STAGES } from './worlds/world1.ts';
import { WORLD_2, WORLD_2_STAGES } from './worlds/world2.ts';
import { WORLD_3, WORLD_3_STAGES } from './worlds/world3.ts';
import { WORLD_4, WORLD_4_STAGES } from './worlds/world4.ts';
import { WORLD_5, WORLD_5_STAGES } from './worlds/world5.ts';
import { WORLD_6, WORLD_6_STAGES } from './worlds/world6.ts';
import { WORLD_7, WORLD_7_STAGES } from './worlds/world7.ts';
import { WORLD_8, WORLD_8_STAGES } from './worlds/world8.ts';
import { WORLD_9, WORLD_9_STAGES } from './worlds/world9.ts';
import { WORLD_10, WORLD_10_STAGES } from './worlds/world10.ts';
import { WORLD_11, WORLD_11_STAGES } from './worlds/world11.ts';

export * from './stageTypes.ts';

/** 全11ワールド構成（World 1〜11 × 各4サブステージ = 計44ステージ） */
export const WORLDS: WorldDefinition[] = [
  WORLD_1,
  WORLD_2,
  WORLD_3,
  WORLD_4,
  WORLD_5,
  WORLD_6,
  WORLD_7,
  WORLD_8,
  WORLD_9,
  WORLD_10,
  WORLD_11,
];

/** 全44ステージ（1-1〜11-4）の順序付き一覧 */
export const STAGES: StageDefinition[] = [
  ...WORLD_1_STAGES,
  ...WORLD_2_STAGES,
  ...WORLD_3_STAGES,
  ...WORLD_4_STAGES,
  ...WORLD_5_STAGES,
  ...WORLD_6_STAGES,
  ...WORLD_7_STAGES,
  ...WORLD_8_STAGES,
  ...WORLD_9_STAGES,
  ...WORLD_10_STAGES,
  ...WORLD_11_STAGES,
];

export const STAGE_IDS_IN_ORDER: string[] = STAGES.map((s) => s.id);

export function getStageById(stageId: string): StageDefinition | undefined {
  return STAGES.find((s) => s.id === stageId);
}
