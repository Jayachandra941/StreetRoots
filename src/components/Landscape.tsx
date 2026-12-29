import { Image, StyleSheet } from 'react-native';

export function Landscape({ subdued = false }: { subdued?: boolean }) {
  return (
    <Image
      accessible={false}
      source={require('../../assets/images/landscape.jpg')}
      style={[StyleSheet.absoluteFill, { width: '100%', height: '100%', opacity: subdued ? 0.22 : 1 }]}
      resizeMode="stretch"
    />
  );
}
