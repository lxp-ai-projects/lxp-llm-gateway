export function mapXAiImageMentions(prompt: string, count: number, offset = 0): string {
  return prompt.replace(
    /(^|[\s([{])@image([1-9]\d*)(?![\p{L}\p{N}_-])/gu,
    (mention, prefix: string, number: string) => {
      const position = Number(number);
      return position <= count ? `${prefix}<IMAGE_${position - 1 + offset}>` : mention;
    },
  );
}
