import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { releasePhoto } from '@/features/create/usePhotoPicker';

export async function thumbnail(uri: string) {
  const context = ImageManipulator.manipulate(uri, { maxWidth: 320, maxHeight: 320 });
  try {
    const image = await context.renderAsync();
    try {
      const saved = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.78, base64: true });
      releasePhoto(saved.uri);
      if (!saved.base64 || saved.base64.length > 180000) throw new Error('Invalid thumbnail');
      return saved.base64;
    } finally {
      image.release();
    }
  } finally {
    context.release();
    releasePhoto(uri);
  }
}
