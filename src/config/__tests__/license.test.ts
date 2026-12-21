import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  assertNgxDataCompliant,
  liveNgxDataEnabled,
  ngxFeedConfigured,
  ngxLicenseGranted,
  usingSampleData,
} from '../license';

function configureFeed() {
  vi.stubEnv('NGX_DATA_API_BASE', 'https://api.ngx.example');
  vi.stubEnv('NGX_DATA_API_KEY', 'secret');
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('ngxFeedConfigured', () => {
  it('is false without both API keys', () => {
    vi.stubEnv('NGX_DATA_API_BASE', 'https://api.ngx.example');
    vi.stubEnv('NGX_DATA_API_KEY', '');
    expect(ngxFeedConfigured()).toBe(false);
  });

  it('is true when base and key are present', () => {
    configureFeed();
    expect(ngxFeedConfigured()).toBe(true);
  });
});

describe('ngxLicenseGranted', () => {
  it('requires the exact "granted" flag (case/space-insensitive)', () => {
    vi.stubEnv('NGX_LICENSE', '  Granted ');
    expect(ngxLicenseGranted()).toBe(true);
  });

  it('is false when blank or anything else', () => {
    vi.stubEnv('NGX_LICENSE', '');
    expect(ngxLicenseGranted()).toBe(false);
    vi.stubEnv('NGX_LICENSE', 'pending');
    expect(ngxLicenseGranted()).toBe(false);
  });
});

describe('liveNgxDataEnabled / usingSampleData', () => {
  it('needs the feed configured AND the licence granted', () => {
    configureFeed();
    vi.stubEnv('NGX_LICENSE', 'granted');
    expect(liveNgxDataEnabled()).toBe(true);
    expect(usingSampleData()).toBe(false);
  });

  it('stays on sample data when the feed is configured but unlicensed', () => {
    configureFeed();
    vi.stubEnv('NGX_LICENSE', '');
    expect(liveNgxDataEnabled()).toBe(false);
    expect(usingSampleData()).toBe(true);
  });

  it('stays on sample data when nothing is configured', () => {
    vi.stubEnv('NGX_DATA_API_BASE', '');
    vi.stubEnv('NGX_DATA_API_KEY', '');
    vi.stubEnv('NGX_LICENSE', '');
    expect(usingSampleData()).toBe(true);
  });
});

describe('assertNgxDataCompliant (hard gate)', () => {
  it('throws when a live feed is configured without the licence', () => {
    configureFeed();
    vi.stubEnv('NGX_LICENSE', '');
    expect(() => assertNgxDataCompliant('test')).toThrow(/NGX_LICENSE/);
  });

  it('does not throw when configured and licensed', () => {
    configureFeed();
    vi.stubEnv('NGX_LICENSE', 'granted');
    expect(() => assertNgxDataCompliant('test')).not.toThrow();
  });

  it('does not throw when no live feed is configured (sample data)', () => {
    vi.stubEnv('NGX_DATA_API_BASE', '');
    vi.stubEnv('NGX_DATA_API_KEY', '');
    expect(() => assertNgxDataCompliant('test')).not.toThrow();
  });
});
