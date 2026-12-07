import { describe, expect, it } from "vitest";
import { markdownTableCell } from "../scripts/markdown";

/**
 * Reads the cells of one Markdown table row the way GitHub does: a backslash escapes
 * the next character, so a pipe splits cells only when an even number of backslashes
 * precede it. Only the escapes markdownTableCell writes (`\\` and `\|`) need decoding.
 */
function readRow(row: string): string[] {
  const cells: string[] = [];
  let current = "";
  for (let i = 0; i < row.length; i++) {
    const ch = row[i];
    if (ch === "\\" && i + 1 < row.length) {
      current += row[++i];
    } else if (ch === "|") {
      cells.push(current);
      current = "";
    } else {
      current += ch;
    }
  }
  cells.push(current);
  return cells.slice(1, -1).map((cell) => cell.trim());
}

const row = (...values: string[]) => `| ${values.map(markdownTableCell).join(" | ")} |`;

describe("rule documentation table cells", () => {
  it.each([
    ["plain text", "Cookie banner missing", "Cookie banner missing"],
    ["a pipe", "a|b", "a\\|b"],
    ["a backslash", "a\\b", "a\\\\b"],
    ["a backslash before a pipe", "a\\|b", "a\\\\\\|b"],
    ["two backslashes before a pipe", "a\\\\|b", "a\\\\\\\\\\|b"],
    ["a trailing backslash", "ends\\", "ends\\\\"],
    ["a leading pipe and backslash", "|\\start", "\\|\\\\start"],
    ["a Windows path", "C:\\rules\\uk|eu", "C:\\\\rules\\\\uk\\|eu"],
  ])("escapes %s", (_label, input, expected) => {
    expect(markdownTableCell(input)).toBe(expected);
  });

  it("folds line breaks and the spaces around them into one space", () => {
    expect(markdownTableCell("first line  \n   second\r\nthird")).toBe("first line second third");
    expect(markdownTableCell("a |\n| b")).toBe("a \\| \\| b");
  });

  it.each([
    ["a|b", "c"],
    ["a\\|b", "c\\"],
    ["\\", "|"],
    ["\\\\|\\\\", "x|\\|y"],
    ["ends\\", "|starts"],
    ["C:\\rules\\uk|eu", "plain"],
  ])("keeps %j and %j as two separate cells with their text intact", (first, second) => {
    expect(readRow(row(first, second))).toEqual([first, second]);
  });

  it("would split cells if backslashes were not escaped first, as before the fix", () => {
    // The row the previous pipe-only escaping wrote for the cells `a\|b` and `c`. It added a
    // backslash before the pipe but not before the backslash already there, so the two
    // backslashes pair up and leave the pipe bare.
    const previousRow = "| a\\\\|b | c |";
    expect(readRow(previousRow)).toEqual(["a\\", "b", "c"]);
    expect(row("a\\|b", "c")).not.toBe(previousRow);
    expect(readRow(row("a\\|b", "c"))).toEqual(["a\\|b", "c"]);
  });
});
