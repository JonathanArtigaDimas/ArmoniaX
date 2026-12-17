/**
 * AppIcons.tsx - Iconos ligeros dibujados con Views
 *
 * Se usan en la pestaña "Cantos y Voz" y en la barra inferior.
 * No requieren fuentes externas ni dependencias nativas y respetan
 * el color recibido para integrarse con el tema de la app.
 */
import React from 'react';
import {Text, View} from 'react-native';

interface IconProps {
  color: string;
  size?: number;
}

/** Nota musical (♪) */
export const MusicNoteIcon: React.FC<IconProps> = ({color, size = 24}) => (
  <Text
    style={{
      color,
      fontSize: size,
      lineHeight: size * 1.15,
      fontWeight: '700',
      includeFontPadding: false,
    }}>
    ♪
  </Text>
);

/** Carpeta */
export const FolderIcon: React.FC<IconProps> = ({color, size = 24}) => (
  <View style={{width: size, height: size * 0.82, justifyContent: 'flex-end'}}>
    <View
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        width: size * 0.46,
        height: size * 0.3,
        backgroundColor: color,
        borderTopLeftRadius: size * 0.08,
        borderTopRightRadius: size * 0.08,
      }}
    />
    <View
      style={{
        width: size,
        height: size * 0.64,
        backgroundColor: color,
        borderRadius: size * 0.1,
      }}
    />
  </View>
);

/** Libro abierto */
export const BookIcon: React.FC<IconProps> = ({color, size = 24}) => (
  <View
    style={{
      width: size,
      height: size * 0.74,
      flexDirection: 'row',
      gap: size * 0.08,
    }}>
    <View
      style={{
        flex: 1,
        backgroundColor: color,
        borderRadius: size * 0.06,
      }}
    />
    <View
      style={{
        flex: 1,
        backgroundColor: color,
        borderRadius: size * 0.06,
      }}
    />
  </View>
);

/** Silueta de persona (selector de género) */
export const PersonIcon: React.FC<IconProps> = ({color, size = 16}) => (
  <View
    style={{
      width: size,
      height: size,
      alignItems: 'center',
      justifyContent: 'center',
    }}>
    <View
      style={{
        width: size * 0.4,
        height: size * 0.4,
        borderRadius: size * 0.2,
        backgroundColor: color,
      }}
    />
    <View
      style={{
        width: size * 0.74,
        height: size * 0.36,
        borderRadius: size * 0.18,
        backgroundColor: color,
        marginTop: size * 0.07,
      }}
    />
  </View>
);

/** Micrófono con base */
export const MicIcon: React.FC<IconProps> = ({color, size = 24}) => {
  const stroke = Math.max(1.5, size * 0.07);

  return (
    <View
      style={{
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <View
        style={{
          width: size * 0.34,
          height: size * 0.46,
          borderRadius: size * 0.17,
          borderWidth: stroke,
          borderColor: color,
        }}
      />
      <View
        style={{
          width: size * 0.54,
          height: size * 0.26,
          borderWidth: stroke,
          borderTopWidth: 0,
          borderColor: color,
          borderBottomLeftRadius: size * 0.27,
          borderBottomRightRadius: size * 0.27,
          marginTop: -size * 0.03,
        }}
      />
      <View
        style={{
          width: stroke,
          height: size * 0.12,
          backgroundColor: color,
        }}
      />
      <View
        style={{
          width: size * 0.3,
          height: stroke,
          borderRadius: stroke / 2,
          backgroundColor: color,
        }}
      />
    </View>
  );
};
