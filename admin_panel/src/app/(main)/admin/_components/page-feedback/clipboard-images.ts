import type { ClipboardEvent } from 'react';

export function attachClipboardImages(
  event: ClipboardEvent<HTMLTextAreaElement>,
  append: (files: File[]) => void,
) {
  const images = Array.from(event.clipboardData.items)
    .filter((item) => item.kind === 'file' && item.type.startsWith('image/'))
    .map((item) => item.getAsFile())
    .filter((file): file is File => Boolean(file));
  const files = images.length ? images : Array.from(event.clipboardData.files)
    .filter((file) => file.type.startsWith('image/'));
  if (!files.length) return;

  event.preventDefault();
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  append(files.map((file, index) => {
    if (file.name && file.name.toLowerCase() !== 'image.png') return file;

    const extension = file.type.split('/')[1] || 'png';
    return new File([file], `ekran-alintisi-${timestamp}-${index + 1}.${extension}`, { type: file.type });
  }));
}
