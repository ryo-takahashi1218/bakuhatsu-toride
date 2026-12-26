// parent のつながりから、各節の段と列（どちらも 1 から）を決める。末端を左から並べ、親は子の中央に置く
// beside の末端は、列を減らすために根の段の右端に置く
export function layoutTree(items, beside = []) {
  const cells = new Map();
  let rows = 0;
  let columns = 0;
  const place = (item, row) => {
    rows = Math.max(rows, row);
    const children = items.filter((other) => other.parent === item.id && !beside.includes(other.id)).map((child) => place(child, row + 1));
    const column = children.length > 0 ? Math.round(children[0] + children.at(-1)) / 2 : ++columns;
    cells.set(item.id, { row, column });
    return column;
  };
  for (const root of items.filter((item) => item.parent === null)) place(root, 1);
  for (const id of beside) cells.set(id, { row: 1, column: columns });
  return { cells, rows, columns };
}
