// 子を持たない節だけが並ぶ枝は、この数で折り返す
const LIST_COLUMNS = 2;
const LIST_FROM = 4;

// parent のつながりから、各節の段と列（どちらも 1 から）を決める。末端を左から並べ、親は子の中央に置く
// 親が items に無い節は、根として並べる
export function layoutTree(items) {
  const cells = new Map();
  const ids = new Set(items.map(({ id }) => id));
  const roots = items.filter((item) => !ids.has(item.parent));
  if (roots.length === items.length && items.length >= LIST_FROM) {
    items.forEach(({ id }, i) => cells.set(id, { row: Math.floor(i / LIST_COLUMNS) + 1, column: (i % LIST_COLUMNS) + 1 }));
    return { cells, rows: Math.ceil(items.length / LIST_COLUMNS), columns: LIST_COLUMNS };
  }
  let rows = 0;
  let columns = 0;
  const place = (item, row) => {
    rows = Math.max(rows, row);
    const children = items.filter((other) => other.parent === item.id).map((child) => place(child, row + 1));
    const column = children.length > 0 ? Math.round(children[0] + children.at(-1)) / 2 : ++columns;
    cells.set(item.id, { row, column });
    return column;
  };
  for (const root of roots) place(root, 1);
  return { cells, rows, columns };
}
