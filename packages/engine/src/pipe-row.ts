/** table과 repeat가 공유하는 구분자와 이스케이프 처리. */
export function splitRow(line: string, mode: 'table' | 'values' = 'values'): string[] {
  let body = line.trim().slice(1);
  if (body.endsWith('|') && !body.endsWith('\\|')) body = body.slice(0, -1);
  const cells: string[] = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]!;
    // 일반 칸만 뒤에서 readText가 다시 읽는다. 짝을 이룬 역슬래시는 그때 한 번만 푼다.
    if (mode === 'table' && ch === '"' && !quoted && /^\s*(?:\.[^\s.{}@#]+\s+)*$/.test(current))
      quoted = true;
    if (quoted && ch === '\\' && body[i + 1] === '\\') {
      current += '\\\\';
      i += 1;
    } else if (ch === '\\' && body[i + 1] === '|') {
      current += '|';
      i += 1;
    } else if (ch === '\\' && body[i + 1] === 'n') {
      current += '\n';
      i += 1;
    } else if (ch === '|') {
      cells.push(current.trim());
      current = '';
      quoted = false;
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}
