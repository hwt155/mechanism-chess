import { describe, expect, it } from 'vitest';
import { Container, Graphics } from 'pixi.js';
import type { GameSnapshot, RuntimeEffect } from '../core/types';
import { PixiRenderer, backendLabel } from './PixiRenderer';

interface DrawEffectContext {
  acquire: () => Graphics;
  text: (...args: unknown[]) => void;
  sprite: (...args: unknown[]) => void;
  fxLayer: Container;
  elementTextures: Map<string, unknown>;
  elapsed: number;
  quality: 'high' | 'low';
  effectTextCount: number;
}

function effect(partial: Partial<RuntimeEffect> & Pick<RuntimeEffect, 'kind'>): RuntimeEffect {
  return {
    id: 1, x: 160, y: 120, radius: 20, ttl: 0.5, maxTtl: 1, element: 'pyro',
    ...partial,
  };
}

/** 以最小伪造上下文调用 PixiRenderer.drawEffect，统计申请与入层的 Graphics 数量。 */
function runDrawEffect(
  fx: RuntimeEffect,
  quality: 'high' | 'low' = 'high',
  effectTextCount = 0,
): { acquired: number; added: number; texts: number; sprites: number } {
  const fxLayer = new Container();
  let acquired = 0;
  let texts = 0;
  let sprites = 0;
  const ctx: DrawEffectContext = {
    acquire: () => { acquired++; return new Graphics(); },
    text: () => { texts++; },
    sprite: () => { sprites++; },
    fxLayer,
    elementTextures: new Map(),
    elapsed: 0.5,
    quality,
    effectTextCount,
  };
  const drawEffect = (PixiRenderer.prototype as unknown as {
    drawEffect: (this: DrawEffectContext, e: GameSnapshot['effects'][number]) => void;
  }).drawEffect;
  drawEffect.call(ctx, fx);
  return { acquired, added: fxLayer.children.length, texts, sprites };
}

describe('PixiRenderer 战斗特效对象归属', () => {
  it('纯文字伤害浮字不申请 Graphics，避免逐帧泄漏上下文与显存', () => {
    for (let i = 0; i < 60; i++) {
      const r = runDrawEffect(effect({ kind: 'text', label: `-${1000 + i}` }));
      expect(r.acquired).toBe(0);
      expect(r.added).toBe(0);
      expect(r.texts).toBe(1);
    }
  });

  it('低画质浮字上限仍生效且不申请 Graphics', () => {
    // 上限 35：达到上限不再绘制文字，未达上限则正常绘制且仍不申请 Graphics
    const atLimit = runDrawEffect(effect({ kind: 'text', label: '-1' }), 'low', 35);
    expect(atLimit.acquired).toBe(0);
    expect(atLimit.texts).toBe(0);
    const belowLimit = runDrawEffect(effect({ kind: 'text', label: '-1' }), 'low', 34);
    expect(belowLimit.acquired).toBe(0);
    expect(belowLimit.texts).toBe(1);
  });

  it('技能、反应与普通矢量特效均申请并归入 fxLayer，反应标签仍正常出字', () => {
    for (const kind of ['skill', 'reaction', 'flame', 'meteorFire'] as const) {
      const r = runDrawEffect(effect({ kind, label: kind === 'reaction' ? '蒸发' : undefined }));
      expect(r.acquired, kind).toBe(1);
      expect(r.added, kind).toBe(1);
      if (kind === 'reaction') {
        expect(r.texts).toBe(1);
        expect(r.sprites).toBe(1);
      }
    }
  });

  it('调试面板后端名称映射为可读文字', () => {
    expect(backendLabel(1)).toBe('WebGL');
    expect(backendLabel(2)).toBe('WebGPU');
    expect(backendLabel(4)).toBe('Canvas');
    expect(backendLabel(9)).toBe('9');
  });
});
