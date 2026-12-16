function machinePriority(name: string): number {
  const normalized = name.normalize('NFC').toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i')
    .replace(/[\s\p{Dash_Punctuation}]+/gu, '');

  switch (normalized) {
    case 'enjeksiyon1': return 0;
    case 'enjeksiyon2': return 1;
    case 'ekstrüzyon':
    case 'ekstruzyon': return 3;
    default: return 2;
  }
}

export function orderMachineGroups<T>(groups: readonly T[], displayName: (group: T) => string): T[] {
  return groups
    .map(group => ({ group, priority: machinePriority(displayName(group)) }))
    .sort((a, b) => a.priority - b.priority)
    .map(({ group }) => group);
}
