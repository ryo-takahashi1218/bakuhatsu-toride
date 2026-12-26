// parent のつながりから、各節の段と列（どちらも 1 から）を決める。末端を左から並べ、親は子の中央に置く
export function layoutTree(items) {
  const cells = new Map();
  let rows = 0;
  let columns = 0;
  const place = (item, row) => {
    rows = Math.max(rows, row);
    const children = items.filter((other) => other.parent === item.id).map((child) => place(child, row + 1));
    const column = children.length > 0 ? (children[0] + children.at(-1)) / 2 : ++columns;
    cells.set(item.id, { row, column });
    return column;
  };
  for (const root of items.filter((item) => item.parent === null)) place(root, 1);
  return { cells, rows, columns };
}
