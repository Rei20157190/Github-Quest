import type { StageDefinition, WorldDefinition } from './stageTypes.ts';
import { WORLD_1, WORLD_1_STAGES } from './worlds/world1.ts';
import { WORLD_2, WORLD_2_STAGES } from './worlds/world2.ts';
import { WORLD_3, WORLD_3_STAGES } from './worlds/world3.ts';
import { WORLD_4, WORLD_4_STAGES } from './worlds/world4.ts';
import { WORLD_5, WORLD_5_STAGES } from './worlds/world5.ts';
import { WORLD_6, WORLD_6_STAGES } from './worlds/world6.ts';
import { WORLD_7, WORLD_7_STAGES } from './worlds/world7.ts';

export * from './stageTypes.ts';

/** 全7ワールド一覧 */
export const WORLDS: ReadonlyArray<WorldDefinition> = [
  WORLD_1,
  WORLD_2,
  WORLD_3,
  WORLD_4,
  WORLD_5,
  WORLD_6,
  WORLD_7,
];

/** 全28ステージ（1-1〜7-4）一覧 */
export const STAGES: ReadonlyArray<StageDefinition> = [
  ...WORLD_1_STAGES,
  ...WORLD_2_STAGES,
  ...WORLD_3_STAGES,
  ...WORLD_4_STAGES,
  ...WORLD_5_STAGES,
  ...WORLD_6_STAGES,
  ...WORLD_7_STAGES,
];

export const STAGE_IDS_IN_ORDER: string[] = STAGES.map((s) => s.id);

export function getStageById(stageId: string): StageDefinition | undefined {
  return STAGES.find((s) => s.id === stageId);
}

export function getWorldById(worldId: number): WorldDefinition | undefined {
  return WORLDS.find((w) => w.id === worldId);
}
