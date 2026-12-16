// Unit tests for GPU-name to quality mapping (Step 3)
import { describe, it, expect } from 'vitest';
import { detectAutoQuality, formatAutoQualityLabel, resolveQuality } from '@/render3d/quality';

describe('GPU quality detection (Step 3)', () => {
  it('picks Low for integrated Intel HD, UHD and Iris GPUs', () => {
    expect(
      detectAutoQuality('ANGLE (Intel, Intel(R) HD Graphics 520 Direct3D11 vs_5_0 ps_5_0, D3D11)'),
    ).toBe('Low');
    expect(
      detectAutoQuality('ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)'),
    ).toBe('Low');
    expect(detectAutoQuality('Intel(R) Iris(R) Xe Graphics')).toBe('Low');
    expect(detectAutoQuality('Mesa Intel(R) Iris(R) Plus Graphics 640')).toBe('Low');
    expect(detectAutoQuality('Intel HD Graphics 4000 OpenGL Engine')).toBe('Low');
  });

  it('picks Low for mobile Mali and Adreno GPUs', () => {
    expect(detectAutoQuality('Mali-G78 MP14')).toBe('Low');
    expect(detectAutoQuality('ARM Mali-T880')).toBe('Low');
    expect(detectAutoQuality('Adreno (TM) 650')).toBe('Low');
    expect(detectAutoQuality('Qualcomm Adreno 730')).toBe('Low');
  });

  it('picks Low when GPU info is missing, empty, or a software renderer', () => {
    expect(detectAutoQuality(null)).toBe('Low');
    expect(detectAutoQuality(undefined)).toBe('Low');
    expect(detectAutoQuality('')).toBe('Low');
    expect(detectAutoQuality('   ')).toBe('Low');
    expect(detectAutoQuality('Google SwiftShader')).toBe('Low');
    expect(detectAutoQuality('llvmpipe (LLVM 15.0.7, 256 bits)')).toBe('Low');
    expect(detectAutoQuality('Microsoft Basic Render Driver')).toBe('Low');
  });

  it('picks Medium for discrete GPUs and Apple Silicon', () => {
    expect(
      detectAutoQuality('ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)'),
    ).toBe('Medium');
    expect(detectAutoQuality('NVIDIA GeForce GTX 1660 Ti')).toBe('Medium');
    expect(
      detectAutoQuality('ANGLE (AMD, AMD Radeon RX 6600 Direct3D11 vs_5_0 ps_5_0, D3D11)'),
    ).toBe('Medium');
    expect(detectAutoQuality('Apple M2')).toBe('Medium');
    expect(detectAutoQuality('Intel(R) Arc(TM) A770 Graphics')).toBe('Medium');
  });

  it('honours explicit user presets and resolves Auto using GPU string', () => {
    const intel = 'ANGLE (Intel, Intel(R) HD Graphics 520 Direct3D11 vs_5_0 ps_5_0, D3D11)';
    const nvidia = 'NVIDIA GeForce RTX 4070';

    expect(resolveQuality('Auto', intel)).toBe('Low');
    expect(resolveQuality('Auto', nvidia)).toBe('Medium');
    expect(resolveQuality('Low', nvidia)).toBe('Low');
    expect(resolveQuality('Medium', intel)).toBe('Medium');
    expect(resolveQuality('High', intel)).toBe('High');
  });

  it('formats honest Auto labels for the Settings UI', () => {
    expect(formatAutoQualityLabel('Intel(R) HD Graphics 520')).toBe('Auto (Low)');
    expect(formatAutoQualityLabel(null)).toBe('Auto (Low)');
    expect(formatAutoQualityLabel('NVIDIA GeForce RTX 3060')).toBe('Auto (Medium)');
  });
});
