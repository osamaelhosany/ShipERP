const FONT_STACKS: Record<string, string> = {
  system: 'system-ui, -apple-system, sans-serif',
  inter: 'Inter, sans-serif',
  poppins: 'Poppins, sans-serif',
  ibm: '"IBM Plex Sans", sans-serif',
  merriweather: 'Merriweather, serif',
};

export const getFontStack = (fontId: string): string =>
  FONT_STACKS[fontId] ?? FONT_STACKS.system;

export const applyFont = (fontId: string): void => {
  document.body.style.fontFamily = getFontStack(fontId);
};
