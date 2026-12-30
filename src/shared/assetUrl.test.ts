import { describe, expect, it } from 'vitest';
import { assetUrl } from './assetUrl';

describe('静态资源路径拼接', () => {
  it('规范化前导斜杠并保留 BASE_URL 前缀', () => {
    const base = import.meta.env.BASE_URL;
    expect(assetUrl('/assets/audio/sfx/ui.click.wav')).toBe(`${base}assets/audio/sfx/ui.click.wav`);
    expect(assetUrl('assets/official/title-backdrop.jpg')).toBe(`${base}assets/official/title-backdrop.jpg`);
    expect(assetUrl('///assets/official/sprites/tower-01.png')).toBe(`${base}assets/official/sprites/tower-01.png`);
  });
});
