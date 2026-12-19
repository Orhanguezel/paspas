export type AssemblyCard = {
  id: string;
  unassigned: boolean;
  assembly: boolean;
  locked: boolean;
  produced: number;
  assemblyContext?: { key: string; side: 'sag' | 'sol' };
};

type AssemblyFlag = { id: string; unassigned: boolean; enabled: boolean };

export function assemblyPair<T extends AssemblyCard>(cards: T[], target: T) {
  if (!target.assemblyContext) return undefined;
  const group = cards.filter((card) => card.assemblyContext?.key === target.assemblyContext?.key);
  const right = group.find((card) => card.assemblyContext?.side === 'sag');
  const left = group.find((card) => card.assemblyContext?.side === 'sol');
  if (group.length === 2 && right && left) return { right, left };
}

export function pendingAssemblyDefault<T extends AssemblyCard>(cards: T[], target: T) {
  const pair = assemblyPair(cards, target);
  if (pair && pair.right.unassigned && pair.left.unassigned && !pair.right.locked && !pair.left.locked && !pair.right.produced && !pair.left.produced && pair.right.assembly && pair.left.assembly) {
    return pair.left;
  }
}

export function selectAssembly<T extends AssemblyCard>(cards: T[], flags: AssemblyFlag[], target: T, enabled: boolean) {
  const pair = assemblyPair(cards, target);
  const group = pair ? [pair.right, pair.left] : [target];
  if ((target.assemblyContext && !pair) || group.some((card) => card.locked || card.produced > 0)) return flags;
  const selected = enabled ? target : group.find((card) => card.id !== target.id);
  const changed = group.some((card) => card.assembly !== (card === selected));
  return [
    ...flags.filter((flag) => group.every((card) => card.id !== flag.id)),
    ...(changed ? group.map((card) => ({ id: card.id, unassigned: card.unassigned, enabled: card === selected })) : []),
  ];
}
