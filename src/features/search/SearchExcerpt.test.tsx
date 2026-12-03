import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MATCH_END, MATCH_START } from '../../data/search';
import { SearchExcerpt } from './SearchExcerpt';

const html = (text: string) => renderToStaticMarkup(<SearchExcerpt text={text} />);

describe('SearchExcerpt', () => {
  it('wraps each marked match in <mark>', () => {
    expect(html(`a ${MATCH_START}b${MATCH_END} c ${MATCH_START}d${MATCH_END}`)).toBe(
      '<span>a <span><mark>b</mark> c </span><span><mark>d</mark></span></span>',
    );
  });

  it('renders HTML in the text as text', () => {
    expect(html(`<img src=x onerror=alert(1)> ${MATCH_START}<b>${MATCH_END}`)).toBe(
      '<span>&lt;img src=x onerror=alert(1)&gt; <span><mark>&lt;b&gt;</mark></span></span>',
    );
  });

  it('keeps an unclosed marker as plain text', () => {
    expect(html(`a ${MATCH_START}b`)).toBe('<span>a <span>b</span></span>');
  });
});
