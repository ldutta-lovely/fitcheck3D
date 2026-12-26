import { describe, expect, it } from 'vitest';

import {
  normalizeUrl,
  isValidProductUrl,
  detectPlatform,
  buildAffiliateUrl,
  parseProductUrl,
} from './affiliate.js';

describe('URL normalization', () => {
  it('preserves HTTPS URLs', () => {
    expect(normalizeUrl('https://example.com/product'))
      .toBe('https://example.com/product');
  });

  it('preserves HTTP URLs', () => {
    expect(normalizeUrl('http://example.com/product'))
      .toBe('http://example.com/product');
  });

  it('adds HTTPS to a bare domain', () => {
    expect(normalizeUrl('amazon.in/product'))
      .toBe('https://amazon.in/product');
  });

  it('trims surrounding whitespace', () => {
    expect(normalizeUrl('  amazon.in/product  '))
      .toBe('https://amazon.in/product');
  });

  it.each(['', '   ', null, undefined])(
    'handles empty input %s',
    (value) => {
      expect(normalizeUrl(value)).toBe('');
    }
  );

  it.each([123, true, {}, [], ['amazon.in']])(
    'rejects non-string input safely',
    (value) => {
      expect(normalizeUrl(value)).toBe('');
    }
  );
});

describe('Product URL validation', () => {
  it.each([
    'https://amazon.in/product',
    'https://www.myntra.com/shirts',
    'https://flipkart.com/product',
    'https://meesho.com/product',
    'https://example.com/product',
    'http://example.com/product',
    'amazon.in/product',
  ])('accepts valid URL %s', (url) => {
    expect(isValidProductUrl(url)).toBe(true);
  });

  it.each([
    '',
    'hello',
    'localhost',
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    'ftp://example.com/product',
    'vbscript:msgbox(1)',
    '/relative/path',
    '//example.com/product',
    'https://user:password@example.com/product',
    'https://user@example.com/product',
    'https://amazon.in@evil.example/product',
  ])('rejects unsafe or invalid URL %s', (url) => {
    expect(isValidProductUrl(url)).toBe(false);
  });

  it.each([123, true, {}, [], null, undefined])(
    'rejects invalid input types without throwing',
    (value) => {
      expect(isValidProductUrl(value)).toBe(false);
    }
  );
});

describe('Platform detection', () => {
  it.each([
    ['https://amazon.in/product', 'amazon'],
    ['https://www.amazon.com/product', 'amazon'],
    ['https://amzn.to/product', 'amazon'],
    ['https://www.myntra.com/shirts', 'myntra'],
    ['https://flipkart.com/product', 'flipkart'],
    ['https://fkrt.it/product', 'flipkart'],
    ['https://meesho.com/product', 'meesho'],
    ['https://example.com/product', 'other'],
  ])('detects the platform for %s', (url, platform) => {
    expect(detectPlatform(url)).toBe(platform);
  });

  it.each([
    'https://amazon.in.evil.example/product',
    'https://fakeamazon.in/product',
    'https://evil.example/amazon.in',
    'https://evil.example/?store=myntra.com',
    'https://evil.example/#flipkart.com',
    'https://amazon.in@evil.example/product',
  ])('rejects platform impersonation: %s', (url) => {
    expect(detectPlatform(url)).toBe('other');
  });
});

describe('Affiliate URL generation', () => {
  it('adds Amazon affiliate parameters', () => {
    const result = buildAffiliateUrl(
      'https://amazon.in/dp/example',
      'amazon',
      { amazonTag: 'test-21' }
    );

    const url = new URL(result.url);

    expect(url.hostname).toBe('amazon.in');
    expect(url.searchParams.get('tag')).toBe('test-21');
    expect(url.searchParams.get('linkCode')).toBe('ll1');
  });

  it('preserves existing query parameters and fragments', () => {
    const result = buildAffiliateUrl(
      'https://amazon.in/product?color=blue#details',
      'amazon',
      { amazonTag: 'test-21' }
    );

    const url = new URL(result.url);

    expect(url.searchParams.get('color')).toBe('blue');
    expect(url.hash).toBe('#details');
  });

  it('replaces an existing affiliate tag', () => {
    const result = buildAffiliateUrl(
      'https://amazon.in/product?tag=old',
      'amazon',
      { amazonTag: 'new-21' }
    );

    const url = new URL(result.url);

    expect(url.searchParams.getAll('tag'))
      .toEqual(['new-21']);
  });

  it('prevents query parameter injection', () => {
    const result = buildAffiliateUrl(
      'https://amazon.in/product',
      'amazon',
      { amazonTag: 'test&admin=true' }
    );

    const url = new URL(result.url);

    expect(url.searchParams.get('tag'))
      .toBe('test&admin=true');

    expect(url.searchParams.has('admin')).toBe(false);
  });

  it('safely encodes Myntra destination URLs', () => {
    const original =
      'https://myntra.com/product?color=red&size=M';

    const result = buildAffiliateUrl(
      original,
      'myntra',
      { cuelinksPid: 'TEST_PID' }
    );

    const url = new URL(result.url);

    expect(url.hostname).toBe('linksredirect.com');
    expect(url.searchParams.get('url')).toBe(original);
    expect(url.searchParams.get('pid')).toBe('TEST_PID');
  });

  it('safely encodes Flipkart destination URLs', () => {
    const original =
      'https://flipkart.com/product?size=L';

    const result = buildAffiliateUrl(
      original,
      'flipkart',
      { admitadCode: 'test-code' }
    );

    const url = new URL(result.url);

    expect(url.hostname).toBe('ad.admitad.com');
    expect(url.searchParams.get('ulp')).toBe(original);
  });

  it('adds Meesho creator parameters', () => {
    const result = buildAffiliateUrl(
      'https://meesho.com/product',
      'meesho',
      { meeshoCreatorId: 'test-creator' }
    );

    const url = new URL(result.url);

    expect(url.searchParams.get('creator'))
      .toBe('test-creator');

    expect(url.searchParams.get('utm_source'))
      .toBe('fitcheck3d');
  });

  it('merges custom query parameters correctly', () => {
    const result = buildAffiliateUrl(
      'https://example.com/product?size=M#details',
      'other',
      {
        customTemplate:
          '{url}?utm_source=fitcheck3d&ref=affiliate',
      }
    );

    const url = new URL(result.url);

    expect(url.searchParams.get('size')).toBe('M');
    expect(url.searchParams.get('utm_source'))
      .toBe('fitcheck3d');
    expect(url.searchParams.get('ref')).toBe('affiliate');
    expect(url.hash).toBe('#details');
  });

  it.each([
    '',
    'javascript:alert(1)',
    'data:text/html,test',
    'ftp://example.com/product',
    'https://user:pass@example.com/product',
    'https://amazon.in@evil.example/product',
  ])('blocks unsafe affiliate destinations: %s', (url) => {
    expect(buildAffiliateUrl(url, 'other').url)
      .toBe('#');
  });

  it('blocks credentials introduced by a custom template', () => {
    const result = buildAffiliateUrl(
      'https://example.com/product',
      'other',
      {
        customTemplate:
          'https://user:pass@evil.example/?target={url}',
      }
    );

    expect(result.url).toBe('#');
  });
});

describe('Product URL parsing', () => {
  it('identifies a male shirt', () => {
    const result = parseProductUrl(
      'https://myntra.com/men-blue-cotton-shirt'
    );

    expect(result.gender).toBe('male');
    expect(result.slot).toBe('top');
    expect(result.style).toBe('shirt');
    expect(result.platform).toBe('myntra');
  });

  it('identifies a female dress', () => {
    const result = parseProductUrl(
      'https://amazon.in/women-floral-midi-dress'
    );

    expect(result.gender).toBe('female');
    expect(result.slot).toBe('dress');
    expect(result.style).toBe('midi_dress');
    expect(result.pattern).toBe('floral');
  });

  it('identifies denim jeans', () => {
    const result = parseProductUrl(
      'https://flipkart.com/men-blue-denim-jeans'
    );

    expect(result.slot).toBe('bottom');
    expect(result.style).toBe('jeans');
    expect(result.pattern).toBe('denim');
  });

  it('marks imported products as custom', () => {
    const result = parseProductUrl(
      'https://example.com/blue-shirt'
    );

    expect(result.isCustom).toBe(true);
    expect(result.title.length).toBeGreaterThan(0);
  });
});

describe('Additional security regression cases', () => {
  it.each([
    'https:///example.com/product',
    'https:example.com/product',
    'http:/example.com/product',
    'https://example.com\\@evil.example',
    'https://user%40example.com@evil.example',
    'blob:https://example.com/product',
    'mailto:user@example.com',
    'tel:1234567890',
    'https://127.0.0.1/product',
    'https://localhost/product',
  ])('rejects malformed or unsupported URL %s', (url) => {
    expect(isValidProductUrl(url)).toBe(false);
  });

  it.each([
    'https://amazon.com.evil.example',
    'https://myntra.com.evil.example',
    'https://flipkart.com.evil.example',
    'https://meesho.com.evil.example',
    'https://evil.example/?redirect=amazon.in',
  ])('rejects deceptive platform references %s', (url) => {
    expect(detectPlatform(url)).toBe('other');
  });

  it('supports legitimate platform subdomains', () => {
    expect(detectPlatform('https://www.amazon.in/product'))
      .toBe('amazon');
  });

  it('supports uppercase hostnames', () => {
    expect(detectPlatform('https://WWW.AMAZON.IN/product'))
      .toBe('amazon');
  });

  it('prevents forced Amazon classification', () => {
    const result = buildAffiliateUrl(
      'https://example.com/product',
      'amazon',
      { amazonTag: 'test-21' }
    );

    const url = new URL(result.url);

    expect(url.searchParams.has('tag')).toBe(false);
  });

  it('prevents forced Flipkart affiliate wrapping', () => {
    const result = buildAffiliateUrl(
      'https://example.com/product',
      'flipkart',
      { admitadCode: 'test-code' }
    );

    expect(new URL(result.url).hostname)
      .toBe('example.com');
  });

  it.each([null, undefined, 123, {}, [], true])(
    'rejects invalid affiliate input %s',
    (value) => {
      expect(buildAffiliateUrl(value, 'other').url)
        .toBe('#');
    }
  );
});
