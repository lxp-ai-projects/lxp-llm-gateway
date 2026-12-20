export function removeReferenceMentions(prompt: string, removedPositions: readonly number[]) {
  if (!removedPositions.length) return prompt;
  return prompt.replace(
    /(^|[\s([{])@image([1-9]\d*)(?![\p{L}\p{N}_-])/gu,
    (mention, prefix: string, number: string) => {
      const position = Number(number);
      if (removedPositions.includes(position)) return prefix;
      const shift = removedPositions.filter((removed) => removed < position).length;
      return shift ? `${prefix}@image${position - shift}` : mention;
    },
  );
}
