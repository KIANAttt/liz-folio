/**
 * Estimate reading time in minutes for mixed CJK + Latin Markdown/MDX content.
 * Honors explicit frontmatter override when provided.
 */
export function estimateReadingMinutes(body?: string, override?: number): number {
  if (typeof override === 'number' && Number.isFinite(override) && override > 0) {
    return Math.max(1, Math.round(override));
  }
  if (!body) return 1;

  // Strip MDX imports/exports, JSX tags, and fenced code blocks (counted separately at lower weight)
  let codeLines = 0;
  const cleaned = body
    .replace(/^import\s+.*$/gm, '')
    .replace(/^export\s+.*$/gm, '')
    .replace(/```[\s\S]*?```/g, (block) => {
      codeLines += Math.max(0, block.split('\n').length - 2);
      return ' ';
    })
    .replace(/`[^`]+`/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_~\-|]/g, ' ');

  const cjkChars = (cleaned.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) || []).length;
  const latinWords = cleaned
    .replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;

  const minutes = cjkChars / 320 + latinWords / 200 + codeLines / 45;
  return Math.max(1, Math.ceil(minutes));
}
