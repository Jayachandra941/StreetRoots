import * as ImagePicker from 'expo-image-picker';
import { useState } from 'react';
import { Platform } from 'react-native';

// The web picker allocates a blob URL for each selected file.
export function releasePhoto(uri?: string) {
  if (Platform.OS === 'web' && uri?.startsWith('blob:')) URL.revokeObjectURL(uri);
}

export function usePhotoPicker() {
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function pickPhoto() {
    if (busy) return;
    setError(undefined);
    setBusy(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: false,
        quality: 0.85,
        exif: false,
      });
      if (result.canceled) return;
      const uri = result.assets[0]?.uri;
      if (!uri) setError('This photo couldn’t be opened. Try another image.');
      return uri;
    } catch {
      setError('Can’t open the photo library. Check photo access in settings and try again.');
    } finally {
      setBusy(false);
    }
  }

  return { error, busy, pickPhoto, clearError: () => setError(undefined) };
}
