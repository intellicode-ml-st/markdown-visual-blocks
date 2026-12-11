import { box } from './box';
import { circle } from './circle';
import { cols } from './cols';
import { diamond } from './diamond';
import { group } from './group';
import { image } from './image';
import { md } from './md';
import { KindRegistry } from './registry';
import { round } from './round';
import { rows } from './rows';
import { table } from './table';
import { text } from './text';

export function createDefaultRegistry(): KindRegistry {
  return new KindRegistry()
    .register(rows)
    .register(cols)
    .register(box)
    .register(round)
    .register(circle)
    .register(diamond)
    .register(text)
    .register(group)
    .register(image)
    .register(md)
    .register(table);
}
