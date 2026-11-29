/**
 * BrandMark — la marca de EnBus.
 *
 * El isotipo (hexágono con el cubo) o, con `conNombre`, el logo completo "enbus".
 * Trazos de `shared/marca.ts` (fuente: `shared/marca/Logo.svg`), los mismos del
 * panel, el sitio y los iconos de la app. `size` es el alto; el ancho sale de la
 * proporción. Con `subtitulo`, una línea debajo. La app no tiene modo oscuro:
 * tono "claro" por defecto.
 *
 *   <BrandMark size={56} />                 // arranque
 *   <BrandMark conNombre />                 // cabecera de Inicio (40)
 *   <BrandMark size={56} conNombre />       // login
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Text } from '@/src/components/ui';
import { Spacing } from '@/src/theme';
import {
  piezasMarca,
  VIEWBOX_ISOTIPO,
  VIEWBOX_LOGO,
  type TonoMarca,
} from '@/src/utils/marca.generated';

type TamanoMarca = 32 | 40 | 56;

/** Alto del logo completo para cada tamaño: las letras ocupan menos que el hexágono. */
const ALTO_CON_NOMBRE: Record<TamanoMarca, number> = {
  32: 28,
  40: 32,
  56: 44,
};

export function BrandMark({
  size = 40,
  conNombre = false,
  subtitulo,
  tono = 'claro',
}: {
  size?: TamanoMarca;
  conNombre?: boolean;
  subtitulo?: string;
  tono?: TonoMarca;
}) {
  const v = conNombre ? VIEWBOX_LOGO : VIEWBOX_ISOTIPO;
  const alto = conNombre ? ALTO_CON_NOMBRE[size] : size;
  const logo = (
    <Svg
      width={Math.round((alto * v.ancho) / v.alto)}
      height={alto}
      viewBox={`${v.x} ${v.y} ${v.ancho} ${v.alto}`}
      accessible={!conNombre}
      accessibilityRole={conNombre ? undefined : 'image'}
      accessibilityLabel={conNombre ? undefined : 'EnBus'}
    >
      {piezasMarca(tono, conNombre).map((p, i) => (
        <Path key={i} d={p.d} fill={p.color} fillRule={p.parImpar ? 'evenodd' : 'nonzero'} />
      ))}
    </Svg>
  );

  if (!conNombre) return logo;

  return (
    <View
      style={s.columna}
      accessible
      accessibilityRole="header"
      accessibilityLabel={subtitulo ? `EnBus, ${subtitulo}` : 'EnBus'}
    >
      {logo}
      {subtitulo ? (
        <Text variant="caption" color="muted" weight="medium" compact style={s.subtitulo}>
          {subtitulo}
        </Text>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  columna: {
    alignItems: 'flex-start',
  },
  subtitulo: {
    marginTop: Spacing.xs,
  },
});
