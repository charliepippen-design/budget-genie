import { describe, expect, it } from 'vitest';
import { igamingPerformUrl } from './igaming-perform-links';

describe('igamingPerformUrl', () => {
  it('keeps the page and adds the three utm parameters, with the placement as campaign', () => {
    expect(igamingPerformUrl('/', 'landing_header')).toBe(
      'https://igamingperform.com/?utm_source=mediaplannerpro&utm_medium=app&utm_campaign=landing_header'
    );
    expect(igamingPerformUrl('/crypto-casino-consulting/', 'app_header_talk_to_us')).toBe(
      'https://igamingperform.com/crypto-casino-consulting/?utm_source=mediaplannerpro&utm_medium=app&utm_campaign=app_header_talk_to_us'
    );
  });
});
