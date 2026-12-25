/**
 * Just enough PHP reading for the samples: top-level functions that start and end at the edge of the line.
 */

export interface Place {
  name: string;
  /** Line numbers, counted from 1. */
  start: number;
  end: number;
}

function functions(lines: string[]): Place[] {
  return lines.flatMap((line, i) => {
    const name = line.match(/^function (\w+)/)?.[1];
    return name ? [{ name, start: i + 1, end: endOf(lines, i, /^\}/) }] : [];
  });
}

/** Every place that hands a function to WordPress, such as add_action(..., 'name') or a REST route. */
function hooks(lines: string[]): Place[] {
  return lines.flatMap((line, i) => {
    if (/^\s*register_rest_route\(/.test(line)) {
      const end = endOf(lines, i, /^\s*\]\);/);
      const name = lines.slice(i, end).join('\n').match(/'callback'\s*=>\s*'(\w+)'/)?.[1];
      return name ? [{ name, start: i + 1, end }] : [];
    }
    const name = line.match(/^\s*(?:add_action\(\s*'(?:wp_ajax_|admin_post_)|add_shortcode\(|add_(?:sub)?menu_page\().*'(\w+)'\s*\)/)?.[1];
    return name ? [{ name, start: i + 1, end: i + 1 }] : [];
  });
}

/** The function a line belongs to. The lines that hook a function count as part of it. */
export function functionAt(code: string, line: number): string {
  const lines = code.split(/\r?\n/);
  return [...functions(lines), ...hooks(lines)].find((place) => line >= place.start && line <= place.end)?.name ?? '(top of file)';
}

/** The functions WordPress calls for outsiders, plus the pages that show what outsiders sent. */
export function waysIn(code: string): string[] {
  return [...new Set(hooks(code.split(/\r?\n/)).map((hook) => hook.name))];
}

export function functionNames(code: string): string[] {
  return functions(code.split(/\r?\n/)).map((place) => place.name);
}

/** Where a function and the lines that hook it are. */
export function placesOf(code: string, name: string): Place[] {
  const lines = code.split(/\r?\n/);
  return [...hooks(lines), ...functions(lines)].filter((place) => place.name === name);
}

/** A function together with the lines that hook it, with line numbers. */
export function showFunction(code: string, name: string): string | null {
  const lines = code.split(/\r?\n/);
  const places = placesOf(code, name);
  if (!places.length) return null;
  return places.map((place) => lines.slice(place.start - 1, place.end).map((line, i) => `${place.start + i}: ${line}`).join('\n')).join('\n');
}

function endOf(lines: string[], from: number, closing: RegExp): number {
  const end = lines.findIndex((line, i) => i >= from && closing.test(line));
  return end < 0 ? lines.length : end + 1;
}
