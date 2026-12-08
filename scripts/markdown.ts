/**
 * Escapes text for one cell of a GitHub-flavoured Markdown table and folds line breaks
 * into spaces. Backslashes are escaped before pipes: otherwise a backslash already in
 * the text would pair with the one added before a pipe and the pipe would split the cell.
 */
export function markdownTableCell(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ");
}
